import { createId } from '@paralleldrive/cuid2'
import { Effect } from 'effect'
import * as z from 'zod'

import {
  MAX_DEVICES_PER_USER,
  RATE_LIMIT_RETRY_AFTER_SEC,
  RECOVERY_CODE_COUNT,
  REFRESH_TOKEN_ABSOLUTE_TTL_SEC,
  REFRESH_TOKEN_REUSE_GRACE_SEC,
  REFRESH_TOKEN_TTL_SEC,
} from '@/api/constants'
import * as RefreshTokenDomain from '@/api/domain'
import * as UserDomain from '@/api/domain'
import {
  BadRequestError,
  ConflictError,
  ReauthenticationError,
  InvalidTokenError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from '@/api/errors'
import * as AuthService from '@/api/services'
import * as JwtService from '@/api/services'
import * as RateLimitService from '@/api/services'
import * as RefreshTokenService from '@/api/services'
import * as TotpService from '@/api/services'

const CreateUserInput = z
  .object({
    username: z.string().brand<'Username'>().meta({
      description: 'ログインに使うユーザー名（アプリ全体で一意）。',
      example: 'alice',
    }),
    fullName: z.string().meta({
      description: 'ユーザー名の代わりに表示する表示名。',
      example: 'Alice',
    }),
    email: z.email().brand<'Email'>().meta({
      description: 'メールアドレス（アプリ全体で一意）。',
      example: 'alice@example.com',
    }),
    password: z.string().brand<'Password'>().meta({
      description: 'ハッシュ化する前の、入力されたままのパスワード。',
      example: 'secret123',
    }),
    clientIp: z.string().brand<'ClientIp'>().meta({
      description: 'リクエストの送り元の IP アドレス。IP ごとのレート制限のキーにする。',
      example: '203.0.113.1',
    }),
  })
  .readonly()
  .meta({
    description: 'ユーザーを登録する入力',
    example: {
      username: 'alice',
      fullName: 'Alice',
      email: 'alice@example.com',
      password: 'secret123',
      clientIp: '203.0.113.1',
    },
  })

/**
 * 新規ユーザーを登録し、2 段階認証の設定に進ませる（2 段階目待ちのトークンを発行する。ログインはまだ）。
 *
 * ユーザー名かメールアドレスがすでに使われていれば登録しない。パスワードは bcrypt でハッシュ化してから保存する。
 * 重複の確認と書き込みの間に同じ値が登録された（競合した）ときも、書き込みが何もしない（ON CONFLICT DO NOTHING）
 * ので ConflictError になる。
 *
 * アカウントの大量作成を止めるため、IP アドレスごとに 60 秒に 5 回までにする。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createUser
 *   participant R as RateLimitService
 *   participant S as AuthService (D1)
 *   participant J as JwtService
 *   U->>R: readRateLimit（signup、IP アドレス）
 *   R-->>U: 上限を超えたら TooManyRequestsError
 *   U->>S: readConflictingUser（username / email の重複を確認）
 *   alt 重複あり
 *     S-->>U: existingUser
 *     U-->>U: ConflictError
 *   else 重複なし
 *     S-->>U: なし
 *     U->>S: createPasswordHash（bcrypt）
 *     S-->>U: hashedPassword
 *     U->>S: createUser
 *     alt 書き込みに成功
 *       S-->>U: createdUser
 *     else 確認の後に同じ値が登録された（一意制約に当たり、何も挿入されない）
 *       S-->>U: undefined
 *       U-->>U: ConflictError
 *     end
 *     U->>J: signMfaToken（次の手順）
 *     J-->>U: mfaToken（2 段階目待ち、10 分）
 *   end
 * ```
 *
 * @param input.username - ログイン用のユーザー名（アプリ全体で一意）
 * @param input.fullName - 表示名
 * @param input.email - メールアドレス（アプリ全体で一意）
 * @param input.password - 平文。ここでハッシュ化する
 * @param input.clientIp - リクエストの送り元の IP アドレス
 * @returns `{ step, mfaToken }`。step は次の手順（setup。2 段階認証の設定）、mfaToken は Cookie に入れる
 *   2 段階目待ちのトークン。ログインは 2 段階認証の設定が終わってから
 * @throws ConflictError ユーザー名かメールアドレスがすでに使われているとき。確認の後、書き込みまでの間に
 *   同じ値が登録されたときも含む（→ 409）
 * @throws TooManyRequestsError 同じ IP アドレスから 60 秒に 5 回を超えたとき（→ 429）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function createUser(input: z.infer<typeof CreateUserInput>) {
  return Effect.gen(function* () {
    const { username, fullName, email, password, clientIp } = input
    const allowed = yield* RateLimitService.readRateLimit({ limiter: 'signup', key: clientIp })
    if (!allowed) {
      return yield* Effect.fail(
        new TooManyRequestsError({
          message: 'アカウントの作成が多すぎます。しばらく待ってから再度お試しください。',
          retryAfterSec: RATE_LIMIT_RETRY_AFTER_SEC,
        }),
      )
    }
    const existingUser = yield* AuthService.readConflictingUser({ username, email })
    if (existingUser !== undefined) {
      return yield* Effect.fail(
        new ConflictError({ message: 'そのユーザー名またはメールアドレスは既に使われています' }),
      )
    }
    const hashedPassword = yield* AuthService.createPasswordHash({ plain: password })
    const createdUser = yield* AuthService.createUser({
      username,
      fullName,
      email,
      password: hashedPassword,
    })
    if (createdUser === undefined) {
      return yield* Effect.fail(
        new ConflictError({ message: 'そのユーザー名またはメールアドレスは既に使われています' }),
      )
    }
    const mfaToken = yield* JwtService.signMfaToken({ userId: createdUser.id, step: 'setup' })
    return { step: 'setup', mfaToken } as const
  })
}

const CreateLoginInput = z
  .object({
    username: z.string().brand<'Username'>().meta({
      description: 'ログインに使うユーザー名（アプリ全体で一意）。',
      example: 'alice',
    }),
    password: z.string().brand<'Password'>().meta({
      description: 'ハッシュ化する前の、入力されたままのパスワード。',
      example: 'secret123',
    }),
    clientIp: z.string().brand<'ClientIp'>().meta({
      description: 'リクエストの送り元の IP アドレス。レート制限のキーにする。',
      example: '203.0.113.1',
    }),
  })
  .readonly()
  .meta({
    description: 'ログインする入力',
    example: {
      username: 'alice',
      password: 'secret123',
      clientIp: '203.0.113.1',
    },
  })

/**
 * ログインの 1 段階目。ユーザー名とパスワードで認証し、2 段階目待ちのトークンを発行する（ログインはまだ）。
 * 2 段階認証が未設定のユーザーは設定（setup）に、設定済みのユーザーはコードの入力（verify）に進む。
 *
 * 「ユーザーがいない」と「パスワードが違う」は同じ UnauthorizedError にまとめ、どちらなのかを外に漏らさない。
 *
 * パスワードの総当たりを止めるため、試行の回数を 2 つの単位で制限する。
 * - IP アドレスとユーザー名の組ごとに 60 秒に 10 回（1 つのアカウントへの総当たり）。ユーザー名だけをキーにすると、
 *   他人のユーザー名で失敗を重ねてその人をログインできなくできるので、IP アドレスと組み合わせる。
 * - IP アドレスごとに 60 秒に 100 回（1 つの IP アドレスから多数のアカウントを試すパスワードスプレー）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createLogin
 *   participant R as RateLimitService
 *   participant S as AuthService (D1)
 *   participant J as JwtService
 *   U->>R: readRateLimit（loginIp、IP アドレス）
 *   R-->>U: 上限を超えたら TooManyRequestsError
 *   U->>R: readRateLimit（login、IP アドレス:ユーザー名）
 *   R-->>U: 上限を超えたら TooManyRequestsError
 *   U->>S: readAuthUserByUsername
 *   S-->>U: foundUser（いなければなし）
 *   U->>S: readPasswordVerification（bcrypt。ハッシュがなければ false）
 *   S-->>U: passwordMatches
 *   alt ユーザーが存在しない、またはパスワード不一致
 *     U-->>U: UnauthorizedError
 *   else 認証成功
 *     U->>J: signMfaToken（次の手順）
 *     J-->>U: mfaToken（2 段階目待ち、10 分）
 *   end
 * ```
 *
 * @param input.username - ログイン用のユーザー名
 * @param input.password - 入力されたままのパスワード
 * @param input.clientIp - リクエストの送り元の IP アドレス（レート制限のキー）
 * @returns `{ step, mfaToken }`。step は次の手順（2 段階認証が未設定なら setup、設定済みなら verify）、
 *   mfaToken は Cookie に入れる 2 段階目待ちのトークン
 * @throws TooManyRequestsError 同じ IP アドレスとユーザー名で 60 秒に 10 回、または同じ IP アドレスで 100 回を超えたとき（→ 429）
 * @throws UnauthorizedError ユーザー名が存在しない、またはパスワードが一致しないとき（→ 401）
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function createLogin(input: z.infer<typeof CreateLoginInput>) {
  return Effect.gen(function* () {
    const { username, password, clientIp } = input
    const allowed =
      (yield* RateLimitService.readRateLimit({ limiter: 'loginIp', key: clientIp })) &&
      (yield* RateLimitService.readRateLimit({
        limiter: 'login',
        key: `${clientIp}:${username.toLowerCase()}`,
      }))
    if (!allowed) {
      return yield* Effect.fail(
        new TooManyRequestsError({
          message: 'ログインの試行が多すぎます。しばらく待ってから再度お試しください。',
          retryAfterSec: RATE_LIMIT_RETRY_AFTER_SEC,
        }),
      )
    }
    const foundUser = yield* AuthService.readAuthUserByUsername({ username })
    const passwordMatches = yield* AuthService.readPasswordVerification({
      plain: password,
      hashed: foundUser?.password,
    })
    if (foundUser === undefined || !passwordMatches) {
      return yield* Effect.fail(
        new UnauthorizedError({ message: 'ユーザー名またはパスワードが正しくありません' }),
      )
    }
    const step = foundUser.totpEnabledAt === null ? 'setup' : 'verify'
    const mfaToken = yield* JwtService.signMfaToken({ userId: foundUser.id, step })
    return { step, mfaToken } as const
  })
}

const ReadMeInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '対象ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'ログイン中ユーザー自身を読み込む入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ログイン中ユーザー自身の情報を読み込む。
 *
 * JWT は期限内でもユーザーが削除済みのことがあるので、見つからなければ NotFoundError にする。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readMe
 *   participant S as AuthService (D1)
 *   U->>S: readUserById
 *   alt 見つかった
 *     S-->>U: foundUser
 *     Note over U: makeAuthUser で組み立て
 *   else 見つからない
 *     S-->>U: なし
 *     U-->>U: NotFoundError
 *   end
 * ```
 *
 * @param input.userId - ログイン中ユーザーの ID。JWT から取り出したもの
 * @returns ログイン中ユーザー（画像は配信 URL に変換済み、パスワードは含まない）
 * @throws NotFoundError ユーザーが存在しないとき（→ 404）
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readMe(input: z.infer<typeof ReadMeInput>) {
  return Effect.gen(function* () {
    const { userId } = input
    const foundUser = yield* AuthService.readUserById({ id: userId })
    if (foundUser === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: 'ユーザーが見つかりません' }))
    }
    return UserDomain.makeAuthUser(foundUser)
  })
}

const CreateRefreshedTokensInput = z
  .object({
    refreshToken: z.string().meta({
      description: 'Cookie から取り出したリフレッシュトークン。',
      example: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig',
    }),
    clientIp: z.string().brand<'ClientIp'>().meta({
      description: 'リクエストの送り元の IP アドレス（端末の記録に残す）。',
      example: '203.0.113.1',
    }),
    userAgent: z.string().brand<'UserAgent'>().nullable().meta({
      description: 'ブラウザ（User-Agent。端末の記録に残す）。',
      example: 'Mozilla/5.0',
    }),
  })
  .readonly()
  .meta({
    description: 'リフレッシュトークンでトークンを出し直す入力',
    example: {
      refreshToken: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig',
      clientIp: '203.0.113.1',
      userAgent: 'Mozilla/5.0',
    },
  })

/**
 * リフレッシュトークンで、アクセストークンとリフレッシュトークンを出し直す（auth ミドルウェアが、
 * アクセストークンが切れたときに呼ぶ）。
 *
 * リフレッシュトークンを端末の系列（refresh_tokens）と照らし合わせ、domain の readRefreshDecision で扱いを決める。
 * - 今の jti なら、新しい jti に入れ替える（ローテーション）。同時に別のリクエストが先に入れ替えていたら、
 *   読み直して 1 つ前の jti として扱う
 * - 入れ替えから 60 秒以内の 1 つ前の jti なら、入れ替えずに今の jti でトークンを出し直す（同時に届いたリクエスト）
 * - それより古い jti なら、盗まれたトークンが使われた可能性があるので、系列ごと取り消す（reuse_detected）
 * - 取り消し済み・期限切れ・別のユーザーの系列なら、ログインし直してもらう
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createRefreshedTokens
 *   participant J as JwtService
 *   participant R as RefreshTokenService (D1)
 *   participant D as RefreshTokenDomain
 *   U->>J: verifyRefreshToken
 *   J-->>U: userId / familyId / jti（検証に失敗したら InvalidTokenError）
 *   U->>R: readRefreshToken(familyId)
 *   U->>D: readRefreshDecision
 *   alt rotate
 *     U->>R: updateRefreshTokenRotation（今の jti のときだけ書き換える）
 *   else grace
 *     Note over U: 入れ替えずに今の jti で出し直す
 *   else reuse
 *     U->>R: updateRefreshTokenRevocation（reuse_detected）
 *     U-->>U: InvalidTokenError
 *   else revoked / expired / invalid
 *     U-->>U: InvalidTokenError
 *   end
 *   U->>J: signAccessToken / signRefreshToken
 * ```
 *
 * @param input.refreshToken - Cookie から取り出したリフレッシュトークン
 * @param input.clientIp - リクエストの送り元の IP アドレス
 * @param input.userAgent - ブラウザ
 * @returns `{ userId, deviceId, accessToken, refreshToken }`
 * @throws InvalidTokenError リフレッシュトークンが使えないとき（→ 401）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function createRefreshedTokens(input: z.infer<typeof CreateRefreshedTokensInput>) {
  return Effect.gen(function* () {
    const { clientIp, userAgent } = input
    const claims = yield* JwtService.verifyRefreshToken({ token: input.refreshToken })
    const { userId, familyId, jti } = claims
    const now = new Date()
    const family = yield* RefreshTokenService.readRefreshToken({ id: familyId })
    if (family === undefined) {
      return yield* Effect.fail(
        new InvalidTokenError({ reason: 'invalid', cause: 'unknown family' }),
      )
    }
    const decision = RefreshTokenDomain.readRefreshDecision({
      family,
      userId,
      jti,
      now,
      graceSec: REFRESH_TOKEN_REUSE_GRACE_SEC,
    })
    if (decision === 'reuse') {
      yield* RefreshTokenService.updateRefreshTokenRevocation({
        userId,
        familyIds: [familyId],
        reason: 'reuse_detected',
        now,
      })
      yield* Effect.logWarning('refresh token reuse detected', familyId)
    }
    if (decision !== 'rotate' && decision !== 'grace') {
      return yield* Effect.fail(
        new InvalidTokenError({
          reason: decision === 'expired' ? 'expired' : 'invalid',
          cause: decision,
        }),
      )
    }
    const next = {
      jti: createId(),
      expiresAt: new Date(
        Math.min(now.getTime() + REFRESH_TOKEN_TTL_SEC * 1000, family.absoluteExpiresAt.getTime()),
      ),
    }
    const rotated =
      decision === 'rotate'
        ? yield* RefreshTokenService.updateRefreshTokenRotation({
            id: familyId,
            fromJti: jti,
            toJti: next.jti,
            now,
            expiresAt: next.expiresAt,
            ip: clientIp,
            userAgent,
          })
        : undefined
    // rotate で書き換えられなかったのは、同時に届いた別のリクエストが先に入れ替えたとき。読み直して今の jti で出し直す
    const latest =
      rotated !== undefined
        ? undefined
        : yield* RefreshTokenService.readRefreshToken({ id: familyId })
    if (rotated === undefined && latest?.revokedAt !== null) {
      return yield* Effect.fail(new InvalidTokenError({ reason: 'invalid', cause: 'revoked' }))
    }
    const accessToken = yield* JwtService.signAccessToken({ userId, deviceId: familyId })
    const refreshToken = yield* JwtService.signRefreshToken({
      userId,
      familyId,
      jti: latest?.currentJti ?? next.jti,
      expiresAt: latest?.expiresAt ?? next.expiresAt,
    })
    return { userId, deviceId: familyId, accessToken, refreshToken } as const
  })
}

const DeleteSessionInput = z
  .object({
    refreshToken: z.string().nullable().meta({
      description: 'Cookie から取り出したリフレッシュトークン（なければ null）。',
      example: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig',
    }),
  })
  .readonly()
  .meta({
    description: 'この端末をログアウトする入力',
    example: {
      refreshToken: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig',
    },
  })

/**
 * この端末をログアウトする。リフレッシュトークンの端末の系列を取り消す（logout）。
 * ログアウトは失敗させない（Cookie は handler が必ず消す）。トークンが使えない・D1 が失敗したときは、ログに残して終える。
 * すでに出したアクセストークンは、期限（最大 15 分）まで使える。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteSession
 *   participant J as JwtService
 *   participant R as RefreshTokenService (D1)
 *   opt リフレッシュトークンがある
 *     U->>J: verifyRefreshToken
 *     U->>R: updateRefreshTokenRevocation（logout）
 *   end
 * ```
 *
 * @param input.refreshToken - Cookie から取り出したリフレッシュトークン（なければ null）
 * @returns 何も返さない Effect（失敗しない）
 */
export function deleteSession(input: z.infer<typeof DeleteSessionInput>) {
  const { refreshToken } = input
  if (refreshToken === null) return Effect.void
  return Effect.gen(function* () {
    const claims = yield* JwtService.verifyRefreshToken({ token: refreshToken })
    yield* RefreshTokenService.updateRefreshTokenRevocation({
      userId: claims.userId,
      familyIds: [claims.familyId],
      reason: 'logout',
      now: new Date(),
    })
  }).pipe(Effect.catch((error) => Effect.logWarning('logout revocation skipped', error._tag)))
}

const DeleteSessionsInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: 'ログイン中のユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'すべての端末からログアウトする入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * すべての端末からログアウトする。ユーザーの端末の系列をすべて取り消す（logout_all）。
 * ほかの端末は、アクセストークンの期限（最大 15 分）が来た時点でログイン画面に戻る。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteSessions
 *   participant R as RefreshTokenService (D1)
 *   U->>R: updateRefreshTokenRevocation（logout_all、すべての系列）
 * ```
 *
 * @param input.userId - ログイン中のユーザーの ID
 * @returns D1 の実行結果を返す Effect
 * @throws DatabaseError D1 の書き込みに失敗したとき（→ 503）
 */
export function deleteSessions(input: z.infer<typeof DeleteSessionsInput>) {
  const { userId } = input
  return RefreshTokenService.updateRefreshTokenRevocation({
    userId,
    reason: 'logout_all',
    now: new Date(),
  })
}

const UpdateRecoveryCodesInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: 'ログイン中のユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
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
    description: 'リカバリーコードを作り直す入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      currentPassword: 'secret123',
      secondFactorCode: { kind: 'totp', code: '123456' },
    },
  })

/**
 * リカバリーコードを作り直す。現在のパスワードと 2 段階認証のコードで本人を確かめ（ステップアップ認証）、
 * 新しいコードを返す。前のコードのうち、まだ使っていないものは使えなくなる（使ったコードの記録は残す）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as updateRecoveryCodes
 *   participant A as AuthService (D1)
 *   participant R as RateLimitService
 *   participant T as TotpService
 *   U->>R: readRateLimit（totp、userId。パスワードとコードの照合をまとめて数える）
 *   Note over U: 60 秒に 10 回を超えたら TooManyRequestsError
 *   U->>A: readPasswordHashById / readPasswordVerification
 *   Note over U: 一致しなければ ReauthenticationError
 *   U->>T: readUserTotp → 6 桁のコードかリカバリーコードを照合
 *   Note over U: 一致しなければ ReauthenticationError
 *   U->>T: createRecoveryCodeValues / updateRecoveryCodes（未使用を消し、新しいコードを保存）
 * ```
 *
 * @param input.userId - ログイン中のユーザーの ID
 * @param input.currentPassword - 再認証に使う現在のパスワード
 * @param input.secondFactorCode - 再認証に使う 2 段階認証のコード（6 桁かリカバリーコード）
 * @returns 新しいリカバリーコード（平文。表示はこのときだけ）
 * @throws ReauthenticationError パスワードかコードが一致しないとき（→ 403）
 * @throws TooManyRequestsError パスワードとコードの照合が 60 秒に 10 回を超えたとき。6 桁のコードを続けて 5 回間違えてから 15 分のあいだ、6 桁のコードを送ったときも同じ（→ 429）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function updateRecoveryCodes(input: z.infer<typeof UpdateRecoveryCodesInput>) {
  return Effect.gen(function* () {
    const { userId, currentPassword, secondFactorCode } = input
    const now = new Date()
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
      if (totp.totpLockedUntil !== null && totp.totpLockedUntil > now) {
        return yield* Effect.fail(
          new TooManyRequestsError({
            message:
              'コードを続けて間違えたため、しばらく 6 桁のコードを入力できません。リカバリーコードは使えます。',
            retryAfterSec: Math.ceil((totp.totpLockedUntil.getTime() - now.getTime()) / 1000),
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
        yield* TotpService.updateUserTotpFailure({ userId, now })
        return yield* Effect.fail(
          new ReauthenticationError({
            field: 'secondFactorCode',
            message: '2 段階認証のコードが正しくありません',
          }),
        )
      }
    } else {
      const codeHash = yield* TotpService.readRecoveryCodeHash({ code: secondFactorCode.code })
      const used = yield* TotpService.updateRecoveryCodeUsed({ userId, codeHash, now })
      if (used === undefined) {
        return yield* Effect.fail(
          new ReauthenticationError({
            field: 'secondFactorCode',
            message: '2 段階認証のコードが正しくありません',
          }),
        )
      }
    }
    const generated = yield* TotpService.createRecoveryCodeValues({ count: RECOVERY_CODE_COUNT })
    yield* TotpService.updateRecoveryCodes({
      userId,
      hashes: generated.map((value) => value.hash),
      now,
    })
    return generated.map((value) => value.code)
  })
}

const ReadDevicesInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: 'ログイン中のユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    deviceId: z.string().brand<'DeviceId'>().meta({
      description: 'この端末の ID（アクセストークンの fam。auth ミドルウェアが取り出したもの）。',
      example: 'rf9a2b3c4d5e6f7g8h9i0j1k',
    }),
  })
  .readonly()
  .meta({
    description: 'ログイン中の端末の一覧を読む入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', deviceId: 'rf9a2b3c4d5e6f7g8h9i0j1k' },
  })

/**
 * ログイン中の端末（今有効な系列）を、最後に使った順に返す。この端末（deviceId）に current を付ける。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readDevices
 *   participant R as RefreshTokenService (D1)
 *   U->>R: readActiveRefreshTokens
 * ```
 *
 * @param input.userId - ログイン中のユーザーの ID
 * @param input.deviceId - この端末の ID
 * @returns 端末の配列（id / ip / userAgent / createdAt / lastUsedAt / current）
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readDevices(input: z.infer<typeof ReadDevicesInput>) {
  return Effect.gen(function* () {
    const { userId, deviceId } = input
    const devices = yield* RefreshTokenService.readActiveRefreshTokens({ userId, now: new Date() })
    return devices.map((device) => ({ ...device, current: device.id === deviceId }) as const)
  })
}

const DeleteDeviceInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: 'ログイン中のユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    deviceId: z.string().brand<'DeviceId'>().meta({
      description: 'ログアウトさせる端末の ID（系列 ID）。',
      example: 'rf9a2b3c4d5e6f7g8h9i0j1k',
    }),
  })
  .readonly()
  .meta({
    description: '選んだ端末をログアウトさせる入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', deviceId: 'rf9a2b3c4d5e6f7g8h9i0j1k' },
  })

/**
 * 選んだ端末をログアウトさせる（remote_logout）。userId で絞るので、ほかの人の端末は取り消せない。
 * その端末は、アクセストークンの期限（最大 15 分）が来た時点でログイン画面に戻る。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteDevice
 *   participant R as RefreshTokenService (D1)
 *   U->>R: updateRefreshTokenRevocation（remote_logout、その系列だけ）
 * ```
 *
 * @param input.userId - ログイン中のユーザーの ID
 * @param input.deviceId - ログアウトさせる端末の ID
 * @returns D1 の実行結果を返す Effect
 * @throws DatabaseError D1 の書き込みに失敗したとき（→ 503）
 */
export function deleteDevice(input: z.infer<typeof DeleteDeviceInput>) {
  const { userId, deviceId } = input
  return RefreshTokenService.updateRefreshTokenRevocation({
    userId,
    familyIds: [deviceId],
    reason: 'remote_logout',
    now: new Date(),
  })
}

const CreateTotpSetupInput = z
  .object({
    userId: z.string().brand<'UserId'>().meta({
      description:
        'パスワードを確かめたユーザーの ID（mfa ミドルウェアが 2 段階目待ちのトークンから取り出したもの）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: '2 段階認証の設定を始める入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
    },
  })

/**
 * 2 段階認証の設定を始める。新しい TOTP の秘密の値を作って暗号化して保存し、認証アプリに登録する情報を返す。
 * 何度呼んでも、そのたびに秘密の値を作り直す（有効にするまで）。有効にしたあとは作り直せない。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createTotpSetup
 *   participant J as JwtService
 *   participant T as TotpService
 *   U->>T: readUserTotp
 *   alt すでに有効
 *     U-->>U: ConflictError
 *   end
 *   U->>T: createTotpSecret / createEncryptedSecret
 *   U->>T: updateUserTotpSecret（有効でないときだけ書き換える）
 * ```
 *
 * @param input.userId - パスワードを確かめたユーザーの ID
 * @returns `{ secret, uri }`（認証アプリに登録する秘密の値と otpauth:// の URI）
 * @throws InvalidTokenError ユーザーがいないとき（→ 401）
 * @throws ConflictError すでに 2 段階認証が有効なとき（→ 409）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function createTotpSetup(input: z.infer<typeof CreateTotpSetupInput>) {
  return Effect.gen(function* () {
    const { userId } = input
    const current = yield* TotpService.readUserTotp({ userId })
    if (current === undefined) {
      return yield* Effect.fail(new InvalidTokenError({ reason: 'invalid', cause: 'no user' }))
    }
    if (current.totpEnabledAt !== null) {
      return yield* Effect.fail(
        new ConflictError({ message: '2 段階認証はすでに設定されています' }),
      )
    }
    const { secret, uri } = yield* TotpService.createTotpSecret({ username: current.username })
    const totpSecret = yield* TotpService.createEncryptedSecret({ plain: secret })
    const saved = yield* TotpService.updateUserTotpSecret({ userId, totpSecret })
    if (saved === undefined) {
      return yield* Effect.fail(
        new ConflictError({ message: '2 段階認証はすでに設定されています' }),
      )
    }
    return { secret, uri } as const
  })
}

const CreateTotpEnrollmentInput = z
  .object({
    userId: z.string().brand<'UserId'>().meta({
      description:
        'パスワードを確かめたユーザーの ID（mfa ミドルウェアが 2 段階目待ちのトークンから取り出したもの）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    code: z
      .string()
      .meta({ description: '認証アプリに表示された 6 桁のコード。', example: '123456' }),
    clientIp: z.string().brand<'ClientIp'>().meta({
      description: 'リクエストの送り元の IP アドレス（端末の記録に残す）。',
      example: '203.0.113.1',
    }),
    userAgent: z.string().brand<'UserAgent'>().nullable().meta({
      description: 'ブラウザ（User-Agent。端末の記録に残す）。',
      example: 'Mozilla/5.0',
    }),
  })
  .readonly()
  .meta({
    description: '2 段階認証の設定を終える入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      code: '123456',
      clientIp: '203.0.113.1',
      userAgent: 'Mozilla/5.0',
    },
  })

/**
 * 2 段階認証の設定を終える。認証アプリのコードが合っていれば有効にし、リカバリーコードを作ってログインさせる
 * （端末の系列を作り、アクセストークンとリフレッシュトークンを出す）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createTotpEnrollment
 *   participant J as JwtService
 *   participant R as RateLimitService
 *   participant T as TotpService
 *   participant RT as RefreshTokenService (D1)
 *   U->>R: readRateLimit（totp、userId）
 *   U->>T: readUserTotp / readDecryptedSecret
 *   alt 違う
 *     U-->>U: UnauthorizedError
 *   end
 *   U->>T: updateUserTotpCounter（コードを確かめて、有効にする）
 *   U->>T: createRecoveryCodeValues / createRecoveryCodes
 *   U->>RT: 端末の上限の確認 / createRefreshToken
 *   U->>J: signAccessToken / signRefreshToken
 * ```
 *
 * @param input.userId - パスワードを確かめたユーザーの ID
 * @param input.code - 認証アプリに表示された 6 桁のコード
 * @param input.clientIp - リクエストの送り元の IP アドレス
 * @param input.userAgent - ブラウザ
 * @returns `{ authUser, recoveryCodes, accessToken, refreshToken }`。recoveryCodes は利用者に 1 回だけ見せる
 * @throws InvalidTokenError すでに 2 段階認証が有効なとき（→ 401）
 * @throws TooManyRequestsError 1 人のユーザーで 60 秒に 10 回を超えたとき（→ 429）
 * @throws BadRequestError 設定を始めていない（秘密の値がない）とき（→ 400）
 * @throws UnauthorizedError コードが違うとき（→ 401）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function createTotpEnrollment(input: z.infer<typeof CreateTotpEnrollmentInput>) {
  return Effect.gen(function* () {
    const { userId, code, clientIp, userAgent } = input
    const allowed = yield* RateLimitService.readRateLimit({ limiter: 'totp', key: userId })
    if (!allowed) {
      return yield* Effect.fail(
        new TooManyRequestsError({
          message: 'コードの入力が多すぎます。しばらく待ってから再度お試しください。',
          retryAfterSec: RATE_LIMIT_RETRY_AFTER_SEC,
        }),
      )
    }
    const current = yield* TotpService.readUserTotp({ userId })
    if (current === undefined || current.totpSecret === null) {
      return yield* Effect.fail(
        new BadRequestError({ message: '2 段階認証の設定を最初からやり直してください' }),
      )
    }
    if (current.totpEnabledAt !== null) {
      return yield* Effect.fail(
        new InvalidTokenError({ reason: 'invalid', cause: 'totp already enabled' }),
      )
    }
    const secret = yield* TotpService.readDecryptedSecret({ encrypted: current.totpSecret })
    const now = new Date()
    const enabled = yield* TotpService.updateUserTotpCounter({
      userId,
      secret,
      code,
      afterCounter: null,
      enabledAt: now,
    })
    if (enabled === undefined) {
      return yield* Effect.fail(new UnauthorizedError({ message: 'コードが正しくありません' }))
    }
    const generated = yield* TotpService.createRecoveryCodeValues({ count: RECOVERY_CODE_COUNT })
    yield* TotpService.createRecoveryCodes({
      userId,
      hashes: generated.map((value) => value.hash),
      now,
    })
    const devices = yield* RefreshTokenService.readActiveRefreshTokens({
      userId,
      now,
    })
    const toRevoke = RefreshTokenDomain.readDevicesToRevoke({ devices, max: MAX_DEVICES_PER_USER })
    if (toRevoke.length > 0) {
      yield* RefreshTokenService.updateRefreshTokenRevocation({
        userId,
        familyIds: toRevoke,
        reason: 'device_limit',
        now,
      })
    }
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
    const refreshToken = yield* JwtService.signRefreshToken({
      userId,
      familyId,
      jti,
      expiresAt,
    })
    const user = yield* AuthService.readUserById({ id: userId })
    if (user === undefined) {
      return yield* Effect.fail(new InvalidTokenError({ reason: 'invalid', cause: 'no user' }))
    }
    return {
      authUser: UserDomain.makeAuthUser(user),
      recoveryCodes: generated.map((value) => value.code),
      accessToken,
      refreshToken,
    } as const
  })
}

const CreateTotpSessionInput = z
  .object({
    userId: z.string().brand<'UserId'>().meta({
      description:
        'パスワードを確かめたユーザーの ID（mfa ミドルウェアが 2 段階目待ちのトークンから取り出したもの）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    code: z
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
        description: '認証アプリの 6 桁のコードか、リカバリーコード（XXXX-XXXX-XXXX-XXXX）。',
        example: { kind: 'totp', code: '123456' },
      }),
    clientIp: z.string().brand<'ClientIp'>().meta({
      description: 'リクエストの送り元の IP アドレス（端末の記録に残す）。',
      example: '203.0.113.1',
    }),
    userAgent: z.string().brand<'UserAgent'>().nullable().meta({
      description: 'ブラウザ（User-Agent。端末の記録に残す）。',
      example: 'Mozilla/5.0',
    }),
  })
  .readonly()
  .meta({
    description: '2 段階目のコードでログインする入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      code: { kind: 'totp', code: '123456' },
      clientIp: '203.0.113.1',
      userAgent: 'Mozilla/5.0',
    },
  })

/**
 * ログインの 2 段階目。認証アプリの 6 桁のコードか、リカバリーコードを確かめてログインさせる
 * （端末の系列を作り、アクセストークンとリフレッシュトークンを出す）。
 *
 * - 6 桁のコードは、最後に受け付けたものより新しい区切りのものだけ受け付ける（同じコードの再利用を防ぐ）
 * - リカバリーコードは、まだ使っていないものだけ受け付け、使った日時を残す
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createTotpSession
 *   participant J as JwtService
 *   participant R as RateLimitService
 *   participant T as TotpService
 *   participant RT as RefreshTokenService (D1)
 *   U->>R: readRateLimit（totp、userId）
 *   alt 6 桁のコード
 *     U->>T: readUserTotp / readDecryptedSecret
 *     U->>T: updateUserTotpCounter（コードを確かめる。新しい区切りのときだけ通る）
 *   else リカバリーコード
 *     U->>T: readRecoveryCodeHash / updateRecoveryCodeUsed（未使用のときだけ）
 *   end
 *   alt 違う・使用済み
 *     U-->>U: UnauthorizedError
 *   end
 *   U->>RT: 端末の上限の確認 / createRefreshToken
 *   U->>J: signAccessToken / signRefreshToken
 * ```
 *
 * @param input.userId - パスワードを確かめたユーザーの ID
 * @param input.code - 認証アプリの 6 桁のコードか、リカバリーコード
 * @param input.clientIp - リクエストの送り元の IP アドレス
 * @param input.userAgent - ブラウザ
 * @returns `{ authUser, accessToken, refreshToken }`
 * @throws InvalidTokenError 2 段階認証が有効でないとき（→ 401）
 * @throws TooManyRequestsError 1 人のユーザーで 60 秒に 10 回を超えたとき。6 桁のコードを続けて 5 回間違えてから 15 分のあいだ、6 桁のコードを送ったときも同じ（→ 429）
 * @throws UnauthorizedError コードが違う・使用済みのとき（→ 401）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function createTotpSession(input: z.infer<typeof CreateTotpSessionInput>) {
  return Effect.gen(function* () {
    const { userId, code, clientIp, userAgent } = input
    const allowed = yield* RateLimitService.readRateLimit({ limiter: 'totp', key: userId })
    if (!allowed) {
      return yield* Effect.fail(
        new TooManyRequestsError({
          message: 'コードの入力が多すぎます。しばらく待ってから再度お試しください。',
          retryAfterSec: RATE_LIMIT_RETRY_AFTER_SEC,
        }),
      )
    }
    const current = yield* TotpService.readUserTotp({ userId })
    if (current === undefined || current.totpSecret === null || current.totpEnabledAt === null) {
      return yield* Effect.fail(
        new InvalidTokenError({ reason: 'invalid', cause: 'totp not enabled' }),
      )
    }
    const now = new Date()
    if (code.kind === 'totp') {
      if (current.totpLockedUntil !== null && current.totpLockedUntil > now) {
        return yield* Effect.fail(
          new TooManyRequestsError({
            message:
              'コードを続けて間違えたため、しばらく 6 桁のコードを入力できません。リカバリーコードは使えます。',
            retryAfterSec: Math.ceil((current.totpLockedUntil.getTime() - now.getTime()) / 1000),
          }),
        )
      }
      const secret = yield* TotpService.readDecryptedSecret({ encrypted: current.totpSecret })
      const updated = yield* TotpService.updateUserTotpCounter({
        userId,
        secret,
        code: code.code,
        afterCounter: current.totpLastCounter,
        enabledAt: null,
      })
      if (updated === undefined) {
        yield* TotpService.updateUserTotpFailure({ userId, now })
        return yield* Effect.fail(new UnauthorizedError({ message: 'コードが正しくありません' }))
      }
    } else {
      const codeHash = yield* TotpService.readRecoveryCodeHash({ code: code.code })
      const used = yield* TotpService.updateRecoveryCodeUsed({ userId, codeHash, now })
      if (used === undefined) {
        return yield* Effect.fail(new UnauthorizedError({ message: 'コードが正しくありません' }))
      }
    }
    const devices = yield* RefreshTokenService.readActiveRefreshTokens({
      userId,
      now,
    })
    const toRevoke = RefreshTokenDomain.readDevicesToRevoke({ devices, max: MAX_DEVICES_PER_USER })
    if (toRevoke.length > 0) {
      yield* RefreshTokenService.updateRefreshTokenRevocation({
        userId,
        familyIds: toRevoke,
        reason: 'device_limit',
        now,
      })
    }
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
    const refreshToken = yield* JwtService.signRefreshToken({
      userId,
      familyId,
      jti,
      expiresAt,
    })
    const user = yield* AuthService.readUserById({ id: userId })
    if (user === undefined) {
      return yield* Effect.fail(new InvalidTokenError({ reason: 'invalid', cause: 'no user' }))
    }
    return { authUser: UserDomain.makeAuthUser(user), accessToken, refreshToken } as const
  })
}
