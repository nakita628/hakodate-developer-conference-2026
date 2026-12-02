import { createId } from '@paralleldrive/cuid2'
import { Effect, Result } from 'effect'
import * as z from 'zod'

import {
  RATE_LIMIT_RETRY_AFTER_SEC,
  REFRESH_TOKEN_ABSOLUTE_TTL_SEC,
  REFRESH_TOKEN_TTL_SEC,
} from '@/api/constants'
import * as CursorDomain from '@/api/domain'
import * as MediaDomain from '@/api/domain'
import * as UserDomain from '@/api/domain'
import {
  BadRequestError,
  ConflictError,
  ReauthenticationError,
  NotFoundError,
  TooManyRequestsError,
} from '@/api/errors'
import * as AuthService from '@/api/services'
import * as BucketService from '@/api/services'
import * as JwtService from '@/api/services'
import * as NotificationService from '@/api/services'
import * as PostService from '@/api/services'
import * as RateLimitService from '@/api/services'
import * as RefreshTokenService from '@/api/services'
import * as TotpService from '@/api/services'
import * as UserService from '@/api/services'

const ReadUserInput = z
  .object({
    username: z.string().brand<'Username'>().meta({
      description: 'ログインに使うユーザー名（アプリ全体で一意）。',
      example: 'alice',
    }),
    viewerId: z.string().brand<'UserId'>().meta({
      description:
        '閲覧者のユーザー ID。結果はこのログイン中ユーザーの視点（フォロー中か）で組み立てる。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'ユーザーのプロフィールを読み込む入力',
    example: { username: 'alice', viewerId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ユーザーのプロフィールを読み込む。フォロワー数・フォロー数と、閲覧者がフォロー中かをつけて返す。
 *
 * 3 つの集計は並行して取る。本人を見ているときは isFollowing を調べずに false にする。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readUser
 *   participant A as AuthService (D1)
 *   participant S as UserService (D1)
 *   U->>A: readUserByUsername
 *   alt 見つからない
 *     A-->>U: なし
 *     U-->>U: NotFoundError
 *   else 見つかった
 *     A-->>U: user
 *     par 並行
 *       U->>S: readFollowerCount
 *     and
 *       U->>S: readFollowingCount
 *     and
 *       U->>S: readFollowExistence（本人以外のときだけ）
 *     end
 *     S-->>U: counts / isFollowing
 *     Note over U: makeUserProfile で組み立て
 *   end
 * ```
 *
 * @param input.username - プロフィールを見るユーザーのユーザー名
 * @param input.viewerId - 閲覧者（ログイン中のユーザー）。フォロー中かの判定に使う
 * @returns プロフィール（画像は配信 URL に変換済み。email は含まない）
 * @throws NotFoundError ユーザーが存在しないとき（→ 404）
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readUser(input: z.infer<typeof ReadUserInput>) {
  return Effect.gen(function* () {
    const { username, viewerId } = input
    const user = yield* AuthService.readUserByUsername({ username })
    if (user === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: 'ユーザーが見つかりません' }))
    }
    const { followersCount, followingCount, isFollowing } = yield* Effect.all(
      {
        followersCount: UserService.readFollowerCount({ userId: user.id }),
        followingCount: UserService.readFollowingCount({ userId: user.id }),
        isFollowing: !UserDomain.isSameUser({ userId: viewerId, targetId: user.id })
          ? UserService.readFollowExistence({ followerId: viewerId, followingId: user.id })
          : Effect.succeed(false),
      },
      { concurrency: 'unbounded' },
    )
    return UserDomain.makeUserProfile({
      user,
      followersCount,
      followingCount,
      isFollowing,
    })
  })
}

const ReadUsersInput = z
  .object({
    prefix: z.string().brand<'UsernamePrefix'>().meta({
      description: 'ユーザー名の先頭の文字（`@al` まで打ったときの `al`）。',
      example: 'al',
    }),
  })
  .readonly()
  .meta({
    description: 'ユーザー名の先頭が一致するユーザーを読み込む入力',
    example: { prefix: 'al' },
  })

/**
 * ユーザー名の先頭が prefix に一致するユーザーを、ユーザーの概要の一覧にして返す（メンションの補完の候補）。
 *
 * 大文字・小文字は区別せず、ユーザー名の順に 8 人まで（件数は service 側の `USER_SEARCH_LIMIT`）。
 * 自分自身も候補に含める。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readUsers
 *   participant S as UserService (D1)
 *   U->>S: readUsersByUsernamePrefix
 *   S-->>U: users
 *   Note over U: makeUserSummary で 1 件ずつ整形
 * ```
 *
 * @param input.prefix - ユーザー名の先頭の文字
 * @returns ユーザーの概要の一覧（画像は配信 URL に変換済み）。一致するユーザーがいなければ空配列
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readUsers(input: z.infer<typeof ReadUsersInput>) {
  return Effect.gen(function* () {
    const users = yield* UserService.readUsersByUsernamePrefix({ prefix: input.prefix })
    return users.map((user) => UserDomain.makeUserSummary(user))
  })
}

const ReadFollowsInput = z
  .object({
    username: z.string().brand<'Username'>().meta({
      description: '一覧を表示するユーザーのユーザー名。',
      example: 'alice',
    }),
    relation: z.enum(['followers', 'following']).meta({
      description:
        '一覧の種類。followers はこのユーザーをフォローしているユーザー、following はこのユーザーがフォローしているユーザー。',
      example: 'followers',
    }),
    cursor: z.string().brand<'Cursor'>().optional().meta({
      description: '前のページのレスポンスの nextCursor。省略すると先頭から。',
      example: '2026-01-15T09:30:00.000+00:00_k9x2m4p7q1r8s3t6u0v5w2y8',
    }),
    rows: z.number().brand<'Rows'>().meta({ description: '1 ページあたりの件数。', example: 20 }),
    viewerId: z.string().brand<'UserId'>().meta({
      description: '閲覧者のユーザー ID。一覧の各ユーザーをフォロー中かの判定に使う。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'フォロワー / フォロー中の一覧を読み込む入力',
    example: {
      username: 'alice',
      relation: 'followers',
      rows: 20,
      viewerId: 'tz4a98xxat96iws9zmbrgj3a',
    },
  })

/**
 * ユーザーのフォロワー、またはフォロー中のユーザーを 1 ページ分読み込み、プロフィールの一覧にして返す。
 *
 * 並びはフォローした日時の新しい順。一覧のユーザーごとのフォロワー数・フォロー数と、閲覧者がフォロー中かを
 * まとめて取る（ユーザーごとには問い合わせない）。1 件もなければ集計のクエリは投げない。
 * 次のページのカーソルは、1 ページ分ちょうど取れたときだけ作る（それより少なければ、もう次はない）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readFollows
 *   participant A as AuthService (D1)
 *   participant S as UserService (D1)
 *   U->>A: readUserByUsername
 *   A-->>U: user
 *   Note over U: 見つからなければ NotFoundError
 *   Note over U: cursor を parseCursor で読む（形は入口で確かめ済み）
 *   alt relation = followers
 *     U->>S: readFollowers
 *   else relation = following
 *     U->>S: readFollowing
 *   end
 *   S-->>U: records
 *   opt records が空でない
 *     par 並行
 *       U->>S: readFollowerCountsByUserIds
 *     and
 *       U->>S: readFollowingCountsByUserIds
 *     and
 *       U->>S: readFollowingIdsByUserIds（閲覧者がフォロー中のユーザー）
 *     end
 *     S-->>U: counts（行がないユーザーは 0 件扱い）/ followedIds
 *   end
 *   Note over U: makeUserProfile で組み立て、makeNextCursor で次のカーソルを作る
 * ```
 *
 * @param input.username - 一覧を表示するユーザーのユーザー名
 * @param input.relation - `followers`（フォロワー）か `following`（フォロー中）
 * @param input.cursor - 前のページの nextCursor。任意
 * @param input.rows - 1 ページの件数
 * @param input.viewerId - 閲覧者 = ログイン中ユーザー。各ユーザーをフォロー中かの判定に使う
 * @returns `{ items, nextCursor }`。items はプロフィールの一覧（画像は配信 URL に変換済み、フォローした日時の新しい順）、
 *   nextCursor は次のページのカーソル（もうなければ null）
 * @throws NotFoundError 対象ユーザーが存在しないとき（→ 404）
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readFollows(input: z.infer<typeof ReadFollowsInput>) {
  return Effect.gen(function* () {
    const { username, relation, cursor, rows: limit, viewerId } = input
    const user = yield* AuthService.readUserByUsername({ username })
    if (user === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: 'ユーザーが見つかりません' }))
    }
    const page = {
      userId: user.id,
      limit,
      cursor: cursor === undefined ? undefined : CursorDomain.parseCursor({ cursor }),
    }
    const records =
      relation === 'followers'
        ? yield* UserService.readFollowers(page)
        : yield* UserService.readFollowing(page)
    const userIds = records.map((record) => record.id)
    const { followers, following, followed } =
      userIds.length === 0
        ? { followers: [], following: [], followed: [] }
        : yield* Effect.all(
            {
              followers: UserService.readFollowerCountsByUserIds({ userIds }),
              following: UserService.readFollowingCountsByUserIds({ userIds }),
              followed: UserService.readFollowingIdsByUserIds({ followerId: viewerId, userIds }),
            },
            { concurrency: 'unbounded' },
          )
    const followersById = new Map(followers.map((value) => [value.userId, value.count] as const))
    const followingById = new Map(following.map((value) => [value.userId, value.count] as const))
    const followedIds = new Set(followed.map((value) => value.userId))
    return {
      items: records.map((record) =>
        UserDomain.makeUserProfile({
          user: record,
          followersCount: followersById.get(record.id) ?? 0,
          followingCount: followingById.get(record.id) ?? 0,
          isFollowing: followedIds.has(record.id),
        }),
      ),
      nextCursor: CursorDomain.makeNextCursor({ rows: records, limit }),
    } as const
  })
}

const ReadSuggestedUsersInput = z
  .object({
    viewerId: z.string().brand<'UserId'>().meta({
      description: '閲覧者のユーザー ID。本人とフォロー中のユーザーを候補から除くのに使う。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'おすすめユーザーを読み込む入力',
    example: { viewerId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * おすすめユーザーを読み込む。候補ごとのフォロワー数・フォロー数をまとめて取り、プロフィールの一覧にする。
 *
 * 候補は「閲覧者本人でも、すでにフォロー中でもないユーザー」をランダムに選んだもの（service 側で絞る）。
 * そのため isFollowing は常に false。候補が 0 件なら集計のクエリは投げない。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readSuggestedUsers
 *   participant S as UserService (D1)
 *   U->>S: readSuggestedUsers
 *   S-->>U: candidates
 *   opt candidates が空でない
 *     par 並行
 *       U->>S: readFollowerCountsByUserIds
 *     and
 *       U->>S: readFollowingCountsByUserIds
 *     end
 *     S-->>U: counts（行がないユーザーは 0 件扱い）
 *   end
 *   Note over U: makeUserProfile で組み立て（isFollowing は常に false）
 * ```
 *
 * @param input.viewerId - 閲覧者 = ログイン中ユーザー。本人とフォロー中のユーザーを候補から除くのに使う
 * @returns おすすめユーザーのプロフィール一覧（画像は配信 URL に変換済み）。候補がなければ空配列
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readSuggestedUsers(input: z.infer<typeof ReadSuggestedUsersInput>) {
  return Effect.gen(function* () {
    const { viewerId } = input
    const candidates = yield* UserService.readSuggestedUsers({ viewerId })
    const candidateIds = candidates.map((user) => user.id)
    const { followers, following } =
      candidateIds.length === 0
        ? { followers: [], following: [] }
        : yield* Effect.all(
            {
              followers: UserService.readFollowerCountsByUserIds({ userIds: candidateIds }),
              following: UserService.readFollowingCountsByUserIds({ userIds: candidateIds }),
            },
            { concurrency: 'unbounded' },
          )
    const followersById = new Map(followers.map((value) => [value.userId, value.count] as const))
    const followingById = new Map(following.map((value) => [value.userId, value.count] as const))
    return candidates.map((user) =>
      UserDomain.makeUserProfile({
        user,
        followersCount: followersById.get(user.id) ?? 0,
        followingCount: followingById.get(user.id) ?? 0,
        isFollowing: false,
      }),
    )
  })
}

const UpdateMeInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '対象ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    fullName: z.string().exactOptional().meta({
      description: 'ユーザー名の代わりに表示する表示名。',
      example: 'Alice',
    }),
    bio: z.string().exactOptional().meta({
      description: 'プロフィールに表示する自己紹介。',
      example: 'Web とコーヒーが好きです',
    }),
    link: z
      .string()
      .exactOptional()
      .meta({ description: '外部リンク URL。', example: 'https://example.com' }),
    profileImg: z
      .file()
      .exactOptional()
      .meta({ description: '新しいプロフィール画像ファイル（任意）。' }),
    coverImg: z.file().exactOptional().meta({ description: '新しいカバー画像ファイル（任意）。' }),
    currentPassword: z.string().brand<'Password'>().exactOptional().meta({
      description: '現在のパスワード（パスワードを変更するときだけ。newPassword と一緒に送る）。',
      example: 'secret123',
    }),
    newPassword: z.string().brand<'NewPassword'>().exactOptional().meta({
      description:
        '新しいパスワード（パスワードを変更するときだけ。currentPassword と一緒に送る）。',
      example: 'newsecret456',
    }),
    secondFactorCode: z
      .object({
        kind: z.enum(['totp', 'recovery']).meta({
          description:
            'コードの種類（入口の検証で見分け済み）。totp は認証アプリの 6 桁、recovery はリカバリーコード。',
          example: 'totp',
        }),
        code: z.string().meta({ description: '入力されたコード。', example: '123456' }),
      })
      .readonly()
      .exactOptional()
      .meta({
        description: '2 段階認証のコード（6 桁かリカバリーコード）。パスワードを変更するときだけ。',
        example: { kind: 'totp', code: '123456' },
      }),
    clientIp: z.string().brand<'ClientIp'>().meta({
      description:
        'リクエストの送り元の IP アドレス（パスワードを変えたとき、新しい端末の系列に残す）。',
      example: '203.0.113.1',
    }),
    userAgent: z.string().brand<'UserAgent'>().nullable().meta({
      description: 'ブラウザ（パスワードを変えたとき、新しい端末の系列に残す）。',
      example: 'Mozilla/5.0',
    }),
  })
  .readonly()
  .meta({
    description: '自分のプロフィールを更新する入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      fullName: 'Alice',
      clientIp: '203.0.113.1',
      userAgent: 'Mozilla/5.0',
    },
  })

/**
 * ログイン中ユーザー自身のプロフィールを更新して返す。送られた項目だけを変える（何もなければ今の値を返す）。
 *
 * - パスワードを変えるときは currentPassword と 2 段階認証のコード（secondFactorCode）の照合が必要
 *   （ステップアップ認証。ログイン中の画面を他人に触られても、パスワードだけでは乗っ取れない）。変えたら、すべての端末のログインを取り消し
 *   （password_change）、今の端末にだけ新しくトークンを出す。パスワードが漏れていても、ほかの端末は
 *   アクセストークンの期限（最大 15 分）でログインし直しになる。
 * - 画像は D1 より先に R2 へ保存する。画像の保存か D1 の更新のどこかで失敗したら、今回保存した画像を消す（補償）。
 * - 更新に成功したら、置き換えた古い画像を消す。
 *
 * R2 の削除はどれもベストエフォートで、失敗してもログに残すだけ（孤立したオブジェクトが残るほうが、
 * 成功した更新を失敗にするより安い）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as updateMe
 *   participant A as AuthService (D1)
 *   participant S as UserService (D1)
 *   participant R2 as BucketService (R2)
 *   participant T as RefreshTokenService (D1)
 *   participant J as JwtService
 *   U->>A: readUserById
 *   A-->>U: currentUser（いなければ NotFoundError）
 *   Note over U: newPassword と currentPassword の片方だけなら BadRequestError
 *   opt newPassword と currentPassword の両方あり
 *     Note over U: secondFactorCode がなければ BadRequestError
 *     Note over U: パスワードとコードの照合が 60 秒に 10 回を超えたら TooManyRequestsError
 *     U->>A: readPasswordHashById / readPasswordVerification
 *     A-->>U: matches
 *     Note over U: currentPassword が一致しないなら ReauthenticationError
 *     U->>A: readUserTotp → 6 桁のコードかリカバリーコードを照合
 *     Note over U: 一致しないなら ReauthenticationError
 *     U->>A: createPasswordHash（新しいパスワード）
 *   end
 *   opt profileImg あり
 *     U->>R2: updateBucket（avatars/…）
 *   end
 *   opt coverImg あり
 *     U->>R2: updateBucket（covers/…）
 *   end
 *   U->>S: updateUser
 *   S-->>U: updatedUser（行がなければ NotFoundError）
 *   opt 画像の保存か更新のどこかで失敗した
 *     U->>R2: deleteBucket で今回保存した画像を削除（失敗はログだけ）
 *     Note over U: 起きたエラー（StorageError / DatabaseError / NotFoundError）で失敗
 *   end
 *   opt 画像を置き換えた
 *     U->>R2: deleteBucket（古い画像。ベストエフォート）
 *   end
 *   opt パスワードを変えた
 *     U->>T: updateRefreshTokenRevocation（password_change、すべての端末）
 *     U->>T: createRefreshToken（今の端末）
 *     U->>J: signAccessToken / signRefreshToken
 *   end
 *   Note over U: makeAuthUser で組み立て
 * ```
 *
 * @param input.userId - ログイン中ユーザー
 * @param input.fullName - 表示名（任意）
 * @param input.bio - 自己紹介（任意）
 * @param input.link - 外部リンク（任意）
 * @param input.profileImg - 新しいアバター画像のファイル（任意）
 * @param input.coverImg - 新しいカバー画像のファイル（任意）
 * @param input.currentPassword - 今のパスワード。パスワードを変えるときだけ newPassword と一緒に送る（任意）
 * @param input.newPassword - 新しいパスワード。パスワードを変えるときだけ currentPassword と一緒に送る（任意）
 * @param input.secondFactorCode - 2 段階認証のコード（6 桁かリカバリーコード）。パスワードを変えるときは必須
 * @param input.clientIp - リクエストの送り元の IP アドレス
 * @param input.userAgent - ブラウザ
 * @returns `{ authUser, tokens }`。authUser は更新後のログイン中ユーザー（画像は配信 URL に変換済み、
 *   パスワードは含まない）。tokens はパスワードを変えたときだけ `{ accessToken, refreshToken }`（変えていなければ null）
 * @throws NotFoundError ユーザーが存在しないとき（→ 404）
 * @throws BadRequestError newPassword と currentPassword の片方だけ、または secondFactorCode なしで送られたとき（→ 400）
 * @throws ReauthenticationError currentPassword か secondFactorCode が一致しないとき（→ 403）
 * @throws TooManyRequestsError パスワードとコードの照合が 60 秒に 10 回を超えたとき。6 桁のコードを続けて 5 回間違えてから 15 分のあいだ、6 桁のコードを送ったときも同じ（→ 429）
 * @throws StorageError 新しい画像を R2 に保存できなかったとき（→ 503）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function updateMe(input: z.infer<typeof UpdateMeInput>) {
  // パスワード変更・画像 2 枚の保存・失敗時の取り下げを 1 つの流れで読めるよう、あえて分けていない。
  // eslint-disable-next-line complexity
  return Effect.gen(function* () {
    const {
      userId,
      fullName,
      bio,
      link,
      profileImg,
      coverImg,
      currentPassword,
      newPassword,
      secondFactorCode,
      clientIp,
      userAgent,
    } = input
    const currentUser = yield* AuthService.readUserById({ id: userId })
    if (currentUser === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: 'ユーザーが見つかりません' }))
    }
    if ((newPassword === undefined) !== (currentPassword === undefined)) {
      return yield* Effect.fail(
        new BadRequestError({
          message:
            'パスワードを変更するには、現在のパスワードと新しいパスワードの両方を入力してください',
        }),
      )
    }
    if (newPassword !== undefined && currentPassword !== undefined) {
      if (secondFactorCode === undefined) {
        return yield* Effect.fail(
          new BadRequestError({
            message: 'パスワードを変更するには、2 段階認証のコードも入力してください',
          }),
        )
      }
      const allowed = yield* RateLimitService.readRateLimit({ limiter: 'totp', key: userId })
      if (!allowed) {
        return yield* Effect.fail(
          new TooManyRequestsError({
            message: 'パスワードかコードの入力が多すぎます。しばらく待ってから再度お試しください。',
            retryAfterSec: RATE_LIMIT_RETRY_AFTER_SEC,
          }),
        )
      }
      const credential = yield* AuthService.readPasswordHashById({ id: userId })
      const matches = yield* AuthService.readPasswordVerification({
        plain: currentPassword,
        hashed: credential?.password,
      })
      if (!matches) {
        return yield* Effect.fail(
          new ReauthenticationError({
            field: 'currentPassword',
            message: '現在のパスワードが正しくありません',
          }),
        )
      }
      const totp = yield* TotpService.readUserTotp({ userId })
      if (totp === undefined || totp.totpSecret === null) {
        return yield* Effect.fail(
          new ReauthenticationError({
            field: 'secondFactorCode',
            message: '2 段階認証のコードが正しくありません',
          }),
        )
      }
      if (secondFactorCode.kind === 'totp') {
        if (totp.totpLockedUntil !== null && totp.totpLockedUntil > new Date()) {
          return yield* Effect.fail(
            new TooManyRequestsError({
              message:
                'コードを続けて間違えたため、しばらく 6 桁のコードを入力できません。リカバリーコードは使えます。',
              retryAfterSec: Math.ceil((totp.totpLockedUntil.getTime() - Date.now()) / 1000),
            }),
          )
        }
        const secret = yield* TotpService.readDecryptedSecret({ encrypted: totp.totpSecret })
        const updated = yield* TotpService.updateUserTotpCounter({
          userId,
          secret,
          code: secondFactorCode.code,
          afterCounter: totp.totpLastCounter,
          enabledAt: null,
        })
        if (updated === undefined) {
          yield* TotpService.updateUserTotpFailure({ userId, now: new Date() })
          return yield* Effect.fail(
            new ReauthenticationError({
              field: 'secondFactorCode',
              message: '2 段階認証のコードが正しくありません',
            }),
          )
        }
      } else {
        const codeHash = yield* TotpService.readRecoveryCodeHash({ code: secondFactorCode.code })
        const used = yield* TotpService.updateRecoveryCodeUsed({
          userId,
          codeHash,
          now: new Date(),
        })
        if (used === undefined) {
          return yield* Effect.fail(
            new ReauthenticationError({
              field: 'secondFactorCode',
              message: '2 段階認証のコードが正しくありません',
            }),
          )
        }
      }
    }
    const password =
      newPassword !== undefined
        ? yield* AuthService.createPasswordHash({ plain: newPassword })
        : undefined
    const profileImgKey =
      profileImg !== undefined
        ? MediaDomain.makeMediaKey({ prefix: 'avatars', id: createId() })
        : undefined
    const coverImgKey =
      coverImg !== undefined
        ? MediaDomain.makeMediaKey({ prefix: 'covers', id: createId() })
        : undefined
    const saved = yield* Effect.result(
      Effect.gen(function* () {
        if (profileImg !== undefined && profileImgKey !== undefined) {
          yield* BucketService.updateBucket({
            key: profileImgKey,
            value: profileImg,
            options: { httpMetadata: { contentType: profileImg.type } },
          })
        }
        if (coverImg !== undefined && coverImgKey !== undefined) {
          yield* BucketService.updateBucket({
            key: coverImgKey,
            value: coverImg,
            options: { httpMetadata: { contentType: coverImg.type } },
          })
        }
        const updatedUser = yield* UserService.updateUser({
          userId: currentUser.id,
          values: {
            fullName,
            bio,
            link,
            password,
            profileImg: profileImgKey,
            coverImg: coverImgKey,
          },
        })
        if (updatedUser === undefined) {
          return yield* Effect.fail(new NotFoundError({ message: 'ユーザーが見つかりません' }))
        }
        return updatedUser
      }),
    )
    if (Result.isFailure(saved)) {
      yield* Effect.forEach(
        [profileImgKey, coverImgKey].filter((key) => key !== undefined),
        (key) =>
          BucketService.deleteBucket({ key }).pipe(
            Effect.catch((error) => Effect.logError('r2 delete failed', error.cause)),
          ),
        { discard: true },
      )
      return yield* Effect.fail(saved.failure)
    }
    const updatedUser = saved.success
    if (profileImgKey !== undefined && currentUser.profileImg !== null) {
      yield* BucketService.deleteBucket({ key: currentUser.profileImg }).pipe(
        Effect.catch((error) => Effect.logError('r2 delete failed', error.cause)),
      )
    }
    if (coverImgKey !== undefined && currentUser.coverImg !== null) {
      yield* BucketService.deleteBucket({ key: currentUser.coverImg }).pipe(
        Effect.catch((error) => Effect.logError('r2 delete failed', error.cause)),
      )
    }
    const authUser = UserDomain.makeAuthUser(updatedUser)
    if (password === undefined) return { authUser, tokens: null } as const
    const now = new Date()
    yield* RefreshTokenService.updateRefreshTokenRevocation({
      userId,
      reason: 'password_change',
      now,
    })
    const familyId = createId()
    const jti = createId()
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SEC * 1000)
    yield* RefreshTokenService.createRefreshToken({
      id: familyId,
      userId,
      currentJti: jti,
      now,
      expiresAt,
      absoluteExpiresAt: new Date(now.getTime() + REFRESH_TOKEN_ABSOLUTE_TTL_SEC * 1000),
      ip: clientIp,
      userAgent,
    })
    const accessToken = yield* JwtService.signAccessToken({ userId, deviceId: familyId })
    const refreshToken = yield* JwtService.signRefreshToken({ userId, familyId, jti, expiresAt })
    return { authUser, tokens: { accessToken, refreshToken } } as const
  })
}

const DeleteMeInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '対象ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    currentPassword: z.string().brand<'Password'>().meta({
      description: '再認証に使う現在のパスワード。',
      example: 'secret123',
    }),
    secondFactorCode: z
      .object({
        kind: z.enum(['totp', 'recovery']).meta({
          description:
            'コードの種類（入口の検証で見分け済み）。totp は認証アプリの 6 桁、recovery はリカバリーコード。',
          example: 'totp',
        }),
        code: z.string().meta({ description: '入力されたコード。', example: '123456' }),
      })
      .readonly()
      .meta({
        description: '再認証に使う 2 段階認証のコード（6 桁かリカバリーコード）。',
        example: { kind: 'totp', code: '123456' },
      }),
  })
  .readonly()
  .meta({
    description: '自分のアカウントを削除する入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      currentPassword: 'secret123',
      secondFactorCode: { kind: 'totp', code: '123456' },
    },
  })

/**
 * ログイン中ユーザー自身のアカウントを完全に削除する。取り消せない操作なので、先にパスワードと
 * 2 段階認証のコードを照合する（ステップアップ認証）。
 *
 * R2 の画像は D1 のカスケードでは消えないので、画像キー（プロフィール・カバー・投稿画像）は
 * **posts の行が消える前に** 集めておき、ユーザー削除後にベストエフォートで消す。D1 の削除
 * （users 1 行と、カスケードで消える投稿・フォロー・リポスト・通知）はまとめてコミットされる。
 * R2 の削除に失敗しても孤立したオブジェクトが残るだけで、削除自体は成功として扱う（エラーはログだけ）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteMe
 *   participant A as AuthService (D1)
 *   participant P as PostService (D1)
 *   participant S as UserService (D1)
 *   participant R2 as BucketService (R2)
 *   U->>A: readUserById
 *   Note over U: 存在しなければ NotFoundError
 *   Note over U: パスワードとコードの照合が 60 秒に 10 回を超えたら TooManyRequestsError
 *   U->>A: readPasswordHashById / readPasswordVerification
 *   Note over U: 一致しなければ ReauthenticationError
 *   U->>A: readUserTotp → 6 桁のコードかリカバリーコードを照合
 *   Note over U: 一致しなければ ReauthenticationError
 *   U->>P: readPostImageKeysByAuthor（削除前に退避）
 *   U->>S: deleteUser（users 1 行。子はカスケードで消える）
 *   U->>R2: deleteBucket × N（並行・ベストエフォート。失敗はログだけ）
 * ```
 *
 * @param input.userId - 削除するユーザー = ログイン中ユーザー
 * @param input.currentPassword - 再認証に使う現在のパスワード
 * @param input.secondFactorCode - 再認証に使う 2 段階認証のコード（6 桁かリカバリーコード）
 * @returns なし（void）
 * @throws NotFoundError ユーザーが存在しないとき（→ 404）
 * @throws ReauthenticationError パスワードかコードが一致しないとき（→ 403）
 * @throws TooManyRequestsError パスワードとコードの照合が 60 秒に 10 回を超えたとき。6 桁のコードを続けて 5 回間違えてから 15 分のあいだ、6 桁のコードを送ったときも同じ（→ 429）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function deleteMe(input: z.infer<typeof DeleteMeInput>) {
  return Effect.gen(function* () {
    const { userId, currentPassword, secondFactorCode } = input
    const currentUser = yield* AuthService.readUserById({ id: userId })
    if (currentUser === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: 'ユーザーが見つかりません' }))
    }
    const allowed = yield* RateLimitService.readRateLimit({ limiter: 'totp', key: userId })
    if (!allowed) {
      return yield* Effect.fail(
        new TooManyRequestsError({
          message: 'パスワードかコードの入力が多すぎます。しばらく待ってから再度お試しください。',
          retryAfterSec: RATE_LIMIT_RETRY_AFTER_SEC,
        }),
      )
    }
    const credential = yield* AuthService.readPasswordHashById({ id: userId })
    const matches = yield* AuthService.readPasswordVerification({
      plain: currentPassword,
      hashed: credential?.password,
    })
    if (!matches) {
      return yield* Effect.fail(
        new ReauthenticationError({
          field: 'currentPassword',
          message: '現在のパスワードが正しくありません',
        }),
      )
    }
    const totp = yield* TotpService.readUserTotp({ userId })
    if (totp === undefined || totp.totpSecret === null) {
      return yield* Effect.fail(
        new ReauthenticationError({
          field: 'secondFactorCode',
          message: '2 段階認証のコードが正しくありません',
        }),
      )
    }
    if (secondFactorCode.kind === 'totp') {
      if (totp.totpLockedUntil !== null && totp.totpLockedUntil > new Date()) {
        return yield* Effect.fail(
          new TooManyRequestsError({
            message:
              'コードを続けて間違えたため、しばらく 6 桁のコードを入力できません。リカバリーコードは使えます。',
            retryAfterSec: Math.ceil((totp.totpLockedUntil.getTime() - Date.now()) / 1000),
          }),
        )
      }
      const secret = yield* TotpService.readDecryptedSecret({ encrypted: totp.totpSecret })
      const updated = yield* TotpService.updateUserTotpCounter({
        userId,
        secret,
        code: secondFactorCode.code,
        afterCounter: totp.totpLastCounter,
        enabledAt: null,
      })
      if (updated === undefined) {
        yield* TotpService.updateUserTotpFailure({ userId, now: new Date() })
        return yield* Effect.fail(
          new ReauthenticationError({
            field: 'secondFactorCode',
            message: '2 段階認証のコードが正しくありません',
          }),
        )
      }
    } else {
      const codeHash = yield* TotpService.readRecoveryCodeHash({ code: secondFactorCode.code })
      const used = yield* TotpService.updateRecoveryCodeUsed({ userId, codeHash, now: new Date() })
      if (used === undefined) {
        return yield* Effect.fail(
          new ReauthenticationError({
            field: 'secondFactorCode',
            message: '2 段階認証のコードが正しくありません',
          }),
        )
      }
    }
    const postImages = yield* PostService.readPostImageKeysByAuthor({ authorId: userId })
    const imageKeys = [
      currentUser.profileImg,
      currentUser.coverImg,
      ...postImages.map((value) => value.img),
    ].filter((key) => key !== null)
    yield* UserService.deleteUser({ userId })
    yield* Effect.forEach(
      imageKeys,
      (key) =>
        BucketService.deleteBucket({ key }).pipe(
          Effect.catch((error) => Effect.logError('r2 delete failed', error.cause)),
        ),
      { concurrency: 'unbounded', discard: true },
    )
  })
}

const CreateFollowInput = z
  .object({
    followerId: z.string().brand<'UserId'>().meta({
      description: 'フォローする側のユーザー ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    username: z.string().brand<'Username'>().meta({
      description: 'ログインに使うユーザー名（アプリ全体で一意）。',
      example: 'alice',
    }),
  })
  .readonly()
  .meta({
    description: 'フォローを作成する入力',
    example: { followerId: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice' },
  })

/**
 * 対象ユーザーをフォローし、フォロー後のプロフィールを返す。何度呼んでも結果は同じ（冪等）。
 *
 * 通知は新しくフォローしたときだけ送る（重複した PUT で通知を連打しないため）。同じ相手への follow の通知が
 * すでにあれば送らない（フォロー → 解除 → フォローを繰り返しても、通知は 1 件のまま）。
 * 通知の作成に失敗してもログに残すだけで、フォロー自体は成功として扱う。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createFollow
 *   participant A as AuthService (D1)
 *   participant S as UserService (D1)
 *   participant N as NotificationService (D1)
 *   U->>A: readUserByUsername
 *   A-->>U: targetUser
 *   Note over U: 見つからなければ NotFoundError / 自分自身なら ConflictError
 *   U->>S: createFollow (INSERT onConflictDoNothing RETURNING)
 *   S-->>U: inserted
 *   Note over U: 直前にどちらかのアカウントが削除されていれば ForeignKeyConstraintError で失敗する
 *   alt 新規（inserted が空でない）
 *     U->>N: readFollowNotificationExistence
 *     opt 同じ相手への follow の通知がまだない
 *       U->>N: createNotification('follow')
 *     end
 *     Note over U,N: 通知の失敗は logError で握りつぶす（フォロー自体は成功）
 *   else すでにフォロー済み
 *     Note over U: 通知しない
 *   end
 *   par 並行
 *     U->>S: readFollowerCount
 *   and
 *     U->>S: readFollowingCount
 *   and
 *     U->>S: readFollowExistence
 *   end
 *   S-->>U: counts / isFollowing
 *   Note over U: makeUserProfile で組み立て
 * ```
 *
 * @param input.followerId - フォローする側 = ログイン中ユーザー
 * @param input.username - フォローされる側のユーザー名
 * @returns フォロー後の対象ユーザーのプロフィール（isFollowing は true、フォロワー数は更新後の値）
 * @throws NotFoundError 対象ユーザーが存在しないとき（→ 404）
 * @throws ForeignKeyConstraintError 書き込みの直前にどちらかのアカウントが削除されたとき（→ 404）
 * @throws ConflictError 自分自身をフォローしようとしたとき（→ 409）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503。通知の失敗は含まない）
 */
export function createFollow(input: z.infer<typeof CreateFollowInput>) {
  return Effect.gen(function* () {
    const { followerId, username } = input
    const targetUser = yield* AuthService.readUserByUsername({ username })
    if (targetUser === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: 'ユーザーが見つかりません' }))
    }
    if (UserDomain.isSameUser({ userId: followerId, targetId: targetUser.id })) {
      return yield* Effect.fail(new ConflictError({ message: '自分自身はフォローできません' }))
    }
    const inserted = yield* UserService.createFollow({ followerId, followingId: targetUser.id })
    if (inserted.length > 0) {
      yield* Effect.gen(function* () {
        const notified = yield* NotificationService.readFollowNotificationExistence({
          fromId: followerId,
          toId: targetUser.id,
        })
        if (!notified) {
          yield* NotificationService.createNotification({
            type: 'follow',
            fromId: followerId,
            toId: targetUser.id,
          })
        }
      }).pipe(Effect.catch((error) => Effect.logError('follow notification failed', error.cause)))
    }
    const { followersCount, followingCount, isFollowing } = yield* Effect.all(
      {
        followersCount: UserService.readFollowerCount({ userId: targetUser.id }),
        followingCount: UserService.readFollowingCount({ userId: targetUser.id }),
        isFollowing: UserService.readFollowExistence({ followerId, followingId: targetUser.id }),
      },
      { concurrency: 'unbounded' },
    )
    return UserDomain.makeUserProfile({
      user: targetUser,
      followersCount,
      followingCount,
      isFollowing,
    })
  })
}

const DeleteFollowInput = z
  .object({
    followerId: z.string().brand<'UserId'>().meta({
      description: 'フォローする側のユーザー ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    username: z.string().brand<'Username'>().meta({
      description: 'ログインに使うユーザー名（アプリ全体で一意）。',
      example: 'alice',
    }),
  })
  .readonly()
  .meta({
    description: 'フォローを解除する入力',
    example: { followerId: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice' },
  })

/**
 * 対象ユーザーのフォローを解除し、解除後のプロフィールを返す。フォローしていなくてもエラーにしない（冪等）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteFollow
 *   participant A as AuthService (D1)
 *   participant S as UserService (D1)
 *   U->>A: readUserByUsername
 *   A-->>U: targetUser
 *   Note over U: 見つからなければ NotFoundError
 *   U->>S: deleteFollow
 *   par 並行
 *     U->>S: readFollowerCount
 *   and
 *     U->>S: readFollowingCount
 *   and
 *     U->>S: readFollowExistence（自分自身が対象なら調べずに false）
 *   end
 *   S-->>U: counts / isFollowing
 *   Note over U: makeUserProfile で組み立て
 * ```
 *
 * @param input.followerId - フォローを解除する側 = ログイン中ユーザー
 * @param input.username - 解除される側のユーザー名
 * @returns 解除後の対象ユーザーのプロフィール（isFollowing は false、フォロワー数は更新後の値）
 * @throws NotFoundError 対象ユーザーが存在しないとき（→ 404）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function deleteFollow(input: z.infer<typeof DeleteFollowInput>) {
  return Effect.gen(function* () {
    const { followerId, username } = input
    const targetUser = yield* AuthService.readUserByUsername({ username })
    if (targetUser === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: 'ユーザーが見つかりません' }))
    }
    yield* UserService.deleteFollow({ followerId, followingId: targetUser.id })
    const { followersCount, followingCount, isFollowing } = yield* Effect.all(
      {
        followersCount: UserService.readFollowerCount({ userId: targetUser.id }),
        followingCount: UserService.readFollowingCount({ userId: targetUser.id }),
        isFollowing: !UserDomain.isSameUser({ userId: followerId, targetId: targetUser.id })
          ? UserService.readFollowExistence({ followerId, followingId: targetUser.id })
          : Effect.succeed(false),
      },
      { concurrency: 'unbounded' },
    )
    return UserDomain.makeUserProfile({
      user: targetUser,
      followersCount,
      followingCount,
      isFollowing,
    })
  })
}
