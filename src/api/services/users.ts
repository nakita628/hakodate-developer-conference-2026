import { and, count, eq, inArray, ne, notInArray, sql } from 'drizzle-orm'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { Effect } from 'effect'
import * as z from 'zod'

import { SUGGESTED_USERS_LIMIT } from '@/api/constants'
import { DatabaseError, ForeignKeyConstraintError } from '@/api/errors'
import { db } from '@/api/infra'
import { follows, users } from '@/db'

const ReadFollowerCountInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '対象のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'フォロワー数を読み込む入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * userId をフォローしているユーザーの数（フォロワー数）を数える。
 *
 * ```mermaid
 * erDiagram
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT COUNT(*) FROM follows WHERE followingId = ?
 * ```
 *
 * @param input.userId - 数える対象のユーザー ID
 * @returns フォロワー数を返す Effect（いなければ 0）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readFollowerCount(input: z.infer<typeof ReadFollowerCountInput>) {
  const { userId } = input
  return Effect.tryPromise({
    try: async () => {
      const record = await db
        .select({ count: count() })
        .from(follows)
        .where(eq(follows.followingId, userId))
        .get()
      return record?.count ?? 0
    },
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadFollowingCountInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '対象のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'フォロー数を読み込む入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * userId がフォローしているユーザーの数（フォロー数）を数える。
 *
 * ```mermaid
 * erDiagram
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT COUNT(*) FROM follows WHERE followerId = ?
 * ```
 *
 * @param input.userId - 数える対象のユーザー ID
 * @returns フォロー数を返す Effect（いなければ 0）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readFollowingCount(input: z.infer<typeof ReadFollowingCountInput>) {
  const { userId } = input
  return Effect.tryPromise({
    try: async () => {
      const record = await db
        .select({ count: count() })
        .from(follows)
        .where(eq(follows.followerId, userId))
        .get()
      return record?.count ?? 0
    },
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadFollowExistenceInput = z
  .object({
    followerId: z
      .string()
      .meta({ description: 'フォローする側のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    followingId: z.string().meta({
      description: 'フォローされる側のユーザー ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'フォロー関係の有無を読み込む入力',
    example: { followerId: 'tz4a98xxat96iws9zmbrgj3a', followingId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * followerId が followingId をフォローしているかを確かめる。複合 PK で 1 行に特定できる。
 *
 * ```mermaid
 * erDiagram
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT followerId FROM follows WHERE (followerId = ? AND followingId = ?)
 * ```
 *
 * @param input.followerId - フォローする側のユーザー ID（ふつうは閲覧者）
 * @param input.followingId - フォローされる側のユーザー ID
 * @returns フォロー済みなら true を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readFollowExistence(input: z.infer<typeof ReadFollowExistenceInput>) {
  const { followerId, followingId } = input
  return Effect.tryPromise({
    try: async () => {
      const record = await db
        .select({ followerId: follows.followerId })
        .from(follows)
        .where(and(eq(follows.followerId, followerId), eq(follows.followingId, followingId)))
        .get()
      return record !== undefined
    },
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadFollowerCountsByUserIdsInput = z
  .object({
    userIds: z
      .array(z.string())
      .readonly()
      .meta({ description: '対象のユーザー ID の一覧。', example: ['tz4a98xxat96iws9zmbrgj3a'] }),
  })
  .readonly()
  .meta({
    description: '複数ユーザーのフォロワー数を読み込む入力',
    example: { userIds: ['tz4a98xxat96iws9zmbrgj3a'] },
  })

/**
 * 複数ユーザーのフォロワー数を 1 クエリでまとめて数える（おすすめユーザー一覧などで N+1 を避ける）。
 *
 * フォロワーが 0 人のユーザーは行が出ないので、0 で補うのは呼び出し側。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ follows : "followingId IN userIds → 件数（フォロワー）"
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 取得の形:
 *
 * ```mermaid
 * flowchart TD
 *   IN[userIds] --> F[follows WHERE followingId IN userIds]
 *   F --> G[GROUP BY followingId → count]
 * ```
 *
 * 発行される SQL（列に別名は付かない。drizzle が select の順に userId / count へ詰め替える）:
 *
 * ```sql
 * SELECT followingId, COUNT(*)
 * FROM follows
 * WHERE followingId IN (?, ...)
 * GROUP BY followingId
 * ```
 *
 * @param input.userIds - 数える対象のユーザー ID（空でないこと。空なら呼び出し側で打ち切る）
 * @returns `{ userId, count }` の配列を返す Effect（userId は follows.followingId）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readFollowerCountsByUserIds(
  input: z.infer<typeof ReadFollowerCountsByUserIdsInput>,
) {
  const { userIds } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({ userId: follows.followingId, count: count() })
        .from(follows)
        .where(inArray(follows.followingId, userIds))
        .groupBy(follows.followingId)
        .all(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadFollowingCountsByUserIdsInput = z
  .object({
    userIds: z
      .array(z.string())
      .readonly()
      .meta({ description: '対象のユーザー ID の一覧。', example: ['tz4a98xxat96iws9zmbrgj3a'] }),
  })
  .readonly()
  .meta({
    description: '複数ユーザーのフォロー数を読み込む入力',
    example: { userIds: ['tz4a98xxat96iws9zmbrgj3a'] },
  })

/**
 * 複数ユーザーのフォロー数を 1 クエリでまとめて数える（おすすめユーザー一覧などで N+1 を避ける）。
 *
 * 誰もフォローしていないユーザーは行が出ないので、0 で補うのは呼び出し側。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ follows : "followerId IN userIds → 件数（フォロー中）"
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 取得の形:
 *
 * ```mermaid
 * flowchart TD
 *   IN[userIds] --> F[follows WHERE followerId IN userIds]
 *   F --> G[GROUP BY followerId → count]
 * ```
 *
 * 発行される SQL（列に別名は付かない。drizzle が select の順に userId / count へ詰め替える）:
 *
 * ```sql
 * SELECT followerId, COUNT(*)
 * FROM follows
 * WHERE followerId IN (?, ...)
 * GROUP BY followerId
 * ```
 *
 * @param input.userIds - 数える対象のユーザー ID（空でないこと。空なら呼び出し側で打ち切る）
 * @returns `{ userId, count }` の配列を返す Effect（userId は follows.followerId）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readFollowingCountsByUserIds(
  input: z.infer<typeof ReadFollowingCountsByUserIdsInput>,
) {
  const { userIds } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({ userId: follows.followerId, count: count() })
        .from(follows)
        .where(inArray(follows.followerId, userIds))
        .groupBy(follows.followerId)
        .all(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadSuggestedUsersInput = z
  .object({
    viewerId: z.string().meta({
      description: '閲覧者のユーザー ID。本人と、本人がフォロー済みのユーザーをおすすめから除く。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'おすすめユーザーを読み込む入力',
    example: { viewerId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * おすすめユーザーとして、閲覧者自身と、閲覧者がすでにフォローしている人を除いたユーザーをランダムに読む。
 *
 * email と password は select しない（他人向けのレスポンスに出るため）。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ follows : "サブクエリ: followerId=閲覧者 → followingId（除外）"
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 取得の形:
 *
 * ```mermaid
 * flowchart TD
 *   SUB[follows WHERE followerId = 閲覧者 → followingId] --> W
 *   U[users] --> W{WHERE id != 閲覧者 AND id NOT IN sub}
 *   W --> O[ORDER BY RANDOM] --> L[limit]
 * ```
 *
 * 並び順は `ORDER BY RANDOM()`。rowid 順に固定すると毎回同じ顔ぶれになるので、リクエストごとに
 * 候補をシャッフルしておすすめを新鮮に保つ。件数は表示用の小さな `SUGGESTED_USERS_LIMIT`（フロントは先頭の数件を
 * 表示し、残りは「もっと見る」で展開する）。候補集合は小さいので全件走査とソートのコストは無視でき、
 * RANDOM() はインデックスで並べられないが、この規模では不要。
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, username, fullName, profileImg, coverImg, bio, link, createdAt
 * FROM users
 * WHERE (id <> ? AND id NOT IN (SELECT followingId FROM follows WHERE followerId = ?))
 * ORDER BY RANDOM()
 * LIMIT ?
 * ```
 *
 * @param input.viewerId - 閲覧者のユーザー ID（ログイン中のユーザー）
 * @returns users の行（id / username / fullName / profileImg / coverImg / bio / link / createdAt）の配列を
 *   返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readSuggestedUsers(input: z.infer<typeof ReadSuggestedUsersInput>) {
  const { viewerId } = input
  return Effect.tryPromise({
    try: () => {
      const followingIds = db
        .select({ id: follows.followingId })
        .from(follows)
        .where(eq(follows.followerId, viewerId))
      return db
        .select({
          id: users.id,
          username: users.username,
          fullName: users.fullName,
          profileImg: users.profileImg,
          coverImg: users.coverImg,
          bio: users.bio,
          link: users.link,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(and(ne(users.id, viewerId), notInArray(users.id, followingIds)))
        .orderBy(sql`RANDOM()`)
        .limit(SUGGESTED_USERS_LIMIT)
        .all()
    },
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const UpdateUserInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '対象のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    values: z
      .object({
        fullName: z.union([z.string(), z.undefined()]),
        bio: z.union([z.string(), z.undefined()]),
        link: z.union([z.string(), z.undefined()]),
        profileImg: z.union([z.string(), z.undefined()]),
        coverImg: z.union([z.string(), z.undefined()]),
        password: z.union([z.string(), z.undefined()]),
      })
      .readonly()
      .meta({
        description: 'ユーザーが変更した項目だけ。省略した項目はそのまま残る。',
        example: { fullName: 'Alice', bio: 'Web とコーヒーが好きです' },
      }),
  })
  .readonly()
  .meta({
    description: 'ユーザーを更新する入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      values: { fullName: 'Alice', bio: 'Web とコーヒーが好きです' },
    },
  })

/**
 * 本人のプロフィール（またはパスワード）を更新する。values で undefined の列は変えない。
 *
 * updatedAt は必ず書く。values がすべて undefined でも SET が空にならず（drizzle は空の SET を例外にする）、
 * 何も変えない更新は、今の行をそのまま返す。
 *
 * **⚠️ セキュリティ**: password を更新しても RETURNING には含めない。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL（SET には渡した列だけがテーブル定義順に並ぶ。下は全列を渡した場合。
 * updatedAt は常に含まれる。たとえば fullName だけなら `SET fullName = ?, updatedAt = ?`）:
 *
 * ```sql
 * UPDATE users
 * SET fullName = ?, password = ?, profileImg = ?, coverImg = ?, bio = ?, link = ?, updatedAt = ?
 * WHERE id = ?
 * RETURNING id, username, fullName, email, profileImg, coverImg, bio, link
 * ```
 *
 * @param input.userId - 更新するユーザーの ID（ログイン中のユーザー）
 * @param input.values - 変える列だけ（fullName / bio / link / profileImg / coverImg / password）。
 *   profileImg / coverImg は R2 に保存済みのキー、password は bcrypt 済みのハッシュ
 * @returns 更新後の行（id / username / fullName / email / profileImg / coverImg / bio / link）を返す Effect。
 *   該当ユーザーがいなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function updateUser(input: z.infer<typeof UpdateUserInput>) {
  const { userId, values } = input
  return Effect.tryPromise({
    try: () =>
      db
        .update(users)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          username: users.username,
          fullName: users.fullName,
          email: users.email,
          profileImg: users.profileImg,
          coverImg: users.coverImg,
          bio: users.bio,
          link: users.link,
        })
        .get(),
    // drizzle の例外は message にパラメータ（パスワードを変えるときはそのハッシュ）を含むので、
    // D1 の元の例外だけを残す（handler がログに出す）
    catch: (cause) =>
      new DatabaseError({ cause: cause instanceof DrizzleQueryError ? cause.cause : cause }),
  })
}

const CreateFollowInput = z
  .object({
    followerId: z
      .string()
      .meta({ description: 'フォローする側のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    followingId: z.string().meta({
      description: 'フォローされる側のユーザー ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'フォローを作成する入力',
    example: { followerId: 'tz4a98xxat96iws9zmbrgj3a', followingId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * フォローを 1 件作る。follows は users 同士の多対多の中間テーブル。
 *
 * 複合 PK (followerId, followingId) と ON CONFLICT DO NOTHING で冪等になる。RETURNING は実際に
 * 挿入した行だけを返すので、重複なら空配列になる。usecase はこれで「新しいフォローか」を見て、
 * 新規のときだけフォロー通知を作る。
 *
 * ```mermaid
 * erDiagram
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（createdAt は JS 側の現在時刻を `?` でバインドする。引数なしの .returning() は
 * 全列になる）:
 *
 * ```sql
 * INSERT INTO follows (followerId, followingId, createdAt)
 * VALUES (?, ?, ?)
 * ON CONFLICT DO NOTHING
 * RETURNING followerId, followingId, createdAt
 * ```
 *
 * @param input.followerId - フォローする側のユーザー ID（ログイン中のユーザー）
 * @param input.followingId - フォローされる側のユーザー ID
 * @returns 挿入した follows の行の配列を返す Effect（新規なら 1 行、すでにフォロー済みなら 0 行）
 * @throws ForeignKeyConstraintError どちらかのアカウントが削除済みのとき（followerId / followingId の外部キー違反。handler で → 404）
 * @throws DatabaseError それ以外で D1 へのクエリが失敗したとき（→ 503）
 */
export function createFollow(input: z.infer<typeof CreateFollowInput>) {
  const { followerId, followingId } = input
  return Effect.tryPromise({
    try: () =>
      db.insert(follows).values({ followerId, followingId }).onConflictDoNothing().returning(),
    catch: (cause) =>
      // 外部キー違反（どちらかのアカウントが削除済み）は ForeignKeyConstraintError にする。drizzle は D1 の例外を cause に包んでいる。
      cause instanceof Error &&
      cause.cause instanceof Error &&
      cause.cause.message.includes('FOREIGN KEY constraint failed')
        ? new ForeignKeyConstraintError({ cause })
        : new DatabaseError({ cause }),
  })
}

const DeleteFollowInput = z
  .object({
    followerId: z
      .string()
      .meta({ description: 'フォローする側のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    followingId: z.string().meta({
      description: 'フォローされる側のユーザー ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'フォローを削除する入力',
    example: { followerId: 'tz4a98xxat96iws9zmbrgj3a', followingId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * フォローを 1 件解除する。複合 PK で 1 行に特定でき、行がなければ何もしない（冪等）。
 *
 * ```mermaid
 * erDiagram
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * DELETE FROM follows WHERE (followerId = ? AND followingId = ?)
 * ```
 *
 * @param input.followerId - フォローする側のユーザー ID（ログイン中のユーザー）
 * @param input.followingId - フォローされる側のユーザー ID
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function deleteFollow(input: z.infer<typeof DeleteFollowInput>) {
  const { followerId, followingId } = input
  return Effect.tryPromise({
    try: () =>
      db
        .delete(follows)
        .where(and(eq(follows.followerId, followerId), eq(follows.followingId, followingId))),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const DeleteUserInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '対象のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({ description: 'ユーザーを削除する入力', example: { userId: 'tz4a98xxat96iws9zmbrgj3a' } })

/**
 * アカウントを削除する（users から 1 行消す）。
 *
 * 子テーブル（posts / follows / reposts / notifications）はすべて ON DELETE CASCADE の FK を持つので
 * 一緒に消える。消えた投稿へのほかの人のリポストも、posts → reposts のカスケードで消える。
 * R2 の画像はカスケードされないので、先に readPostImageKeysByAuthor などでキーを集め、usecase が別に消す。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ posts         : "ON DELETE CASCADE (authorId)"
 *   users ||--o{ follows       : "ON DELETE CASCADE (followerId / followingId)"
 *   users ||--o{ reposts       : "ON DELETE CASCADE (userId)"
 *   users ||--o{ notifications : "ON DELETE CASCADE (fromId / toId)"
 *   posts ||--o{ reposts       : "ON DELETE CASCADE (postId)"
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   reposts {
 *     string userId PK, FK "リポストしたユーザー（users.id）"
 *     string postId PK, FK "リポストされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   notifications {
 *     string id PK "通知 ID"
 *     string type "種類（follow）"
 *     boolean read "既読フラグ"
 *     string fromId FK "通知を発生させたユーザー（users.id）"
 *     string toId FK "宛先ユーザー（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（子テーブルは FK の ON DELETE CASCADE で消えるので、発行するのはこの 1 文だけ）:
 *
 * ```sql
 * DELETE FROM users WHERE id = ?
 * ```
 *
 * @param input.userId - 削除するユーザーの ID（ログイン中のユーザー）
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function deleteUser(input: z.infer<typeof DeleteUserInput>) {
  const { userId } = input
  return Effect.tryPromise({
    try: () => db.delete(users).where(eq(users.id, userId)),
    catch: (cause) => new DatabaseError({ cause }),
  })
}
