import { Effect } from 'effect'
import { sign, verify } from 'hono/jwt'
import { JwtTokenExpired } from 'hono/utils/jwt/types'
import * as z from 'zod'

import {
  ACCESS_TOKEN_TTL_SEC,
  JWT_ACCESS_AUDIENCE,
  JWT_ALG,
  JWT_ISSUER,
  JWT_MFA_AUDIENCE,
  JWT_REFRESH_AUDIENCE,
  MFA_TOKEN_TTL_SEC,
} from '@/api/constants'
import { InvalidTokenError } from '@/api/errors'
import { env } from '@/data'

const SignAccessTokenInput = z
  .object({
    userId: z.string().meta({
      description: 'トークンの sub に入れるユーザー ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    deviceId: z.string().meta({
      description: 'この端末の ID（端末の系列 ID、refresh_tokens.id）。fam クレームに入れる。',
      example: 'rf9a2b3c4d5e6f7g8h9i0j1k',
    }),
  })
  .readonly()
  .meta({
    description: 'アクセストークンに署名する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', deviceId: 'rf9a2b3c4d5e6f7g8h9i0j1k' },
  })

/**
 * アクセストークン（JWT）に署名する。D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * クレームは sub（ユーザー ID）・fam（この端末の ID）・iss・aud（アクセス用）・iat（今）・exp（今 + 15 分）だけで、
 * 機密の情報は入れない（JWT のペイロードは誰でも読める）。
 *
 * ```mermaid
 * flowchart LR
 *   U[userId / deviceId] --> C[sub / fam / iss / aud=api<br/>iat = 今 / exp = 今 + 15 分] --> S[sign<br/>JWT_SECRET / HS256] --> T[JWT 文字列]
 * ```
 *
 * @param input.userId - トークンの `sub` に入れるユーザー ID
 * @param input.deviceId - トークンの `fam` に入れる、この端末の ID
 * @returns 署名済みの JWT 文字列を返す Effect（失敗しない）
 */
export function signAccessToken(input: z.infer<typeof SignAccessTokenInput>) {
  const { userId, deviceId } = input
  return Effect.promise(() => {
    const now = Math.floor(Date.now() / 1000)
    return sign(
      {
        sub: userId,
        fam: deviceId,
        iss: JWT_ISSUER,
        aud: JWT_ACCESS_AUDIENCE,
        iat: now,
        exp: now + ACCESS_TOKEN_TTL_SEC,
      },
      env.JWT_SECRET,
      JWT_ALG,
    )
  })
}

const SignRefreshTokenInput = z
  .object({
    userId: z.string().meta({
      description: 'トークンの sub に入れるユーザー ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    familyId: z.string().meta({
      description: '端末の系列 ID（refresh_tokens.id）。fam クレームに入れる。',
      example: 'rf9a2b3c4d5e6f7g8h9i0j1k',
    }),
    jti: z.string().meta({
      description: 'このリフレッシュトークンの ID（refresh_tokens.currentJti）。',
      example: 'jt9a2b3c4d5e6f7g8h9i0j1k',
    }),
    expiresAt: z.date().meta({
      description: '有効期限（refresh_tokens.expiresAt）。exp に入れる。',
      example: '2026-02-14T09:30:00.000Z',
    }),
  })
  .readonly()
  .meta({
    description: 'リフレッシュトークンに署名する入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      familyId: 'rf9a2b3c4d5e6f7g8h9i0j1k',
      jti: 'jt9a2b3c4d5e6f7g8h9i0j1k',
      expiresAt: '2026-02-14T09:30:00.000Z',
    },
  })

/**
 * リフレッシュトークン（JWT）に署名する。D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * aud をアクセストークンと分けるので、アクセストークンとしては使えない。fam（端末の系列）と jti（このトークンの ID）を
 * 入れ、リフレッシュのときに refresh_tokens の行と照らし合わせる。
 *
 * ```mermaid
 * flowchart LR
 *   I[userId / familyId / jti / expiresAt] --> C[sub / iss / aud=refresh / fam / jti<br/>iat = 今 / exp = expiresAt] --> S[sign<br/>JWT_SECRET / HS256] --> T[JWT 文字列]
 * ```
 *
 * @param input.userId - トークンの `sub` に入れるユーザー ID
 * @param input.familyId - 端末の系列 ID
 * @param input.jti - このリフレッシュトークンの ID
 * @param input.expiresAt - 有効期限
 * @returns 署名済みの JWT 文字列を返す Effect（失敗しない）
 */
export function signRefreshToken(input: z.infer<typeof SignRefreshTokenInput>) {
  const { userId, familyId, jti, expiresAt } = input
  return Effect.promise(() => {
    const now = Math.floor(Date.now() / 1000)
    return sign(
      {
        sub: userId,
        iss: JWT_ISSUER,
        aud: JWT_REFRESH_AUDIENCE,
        fam: familyId,
        jti,
        iat: now,
        exp: Math.floor(expiresAt.getTime() / 1000),
      },
      env.JWT_SECRET,
      JWT_ALG,
    )
  })
}

const VerifyAccessTokenInput = z
  .object({
    token: z.string().meta({
      description: 'Cookie から取り出したアクセストークン（JWT 文字列）。',
      example: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig',
    }),
  })
  .readonly()
  .meta({
    description: 'アクセストークンを検証する入力',
    example: { token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig' },
  })

const AccessClaims = z
  .object({
    // ユーザー ID は cuid2 の 24 文字。z.cuid2() は英小文字と数字しか見ないので、長さも確かめる。
    sub: z
      .cuid2()
      .length(24)
      .brand<'UserId'>()
      .meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    fam: z
      .string()
      .min(1)
      .brand<'DeviceId'>()
      .meta({ description: 'この端末の ID。', example: 'rf9a2b3c4d5e6f7g8h9i0j1k' }),
  })
  .readonly()
  .meta({ description: 'アクセストークンから取り出すクレーム' })

/**
 * アクセストークンを検証し、ユーザー ID とこの端末の ID を返す。D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * 署名（HS256 に固定）・exp・iat・iss・aud（アクセス用）を確かめる。失敗したら InvalidTokenError で、
 * 理由は期限切れなら `expired`、それ以外（改ざん・別の鍵・リフレッシュトークンを渡された など）なら `invalid`。
 *
 * ```mermaid
 * flowchart TD
 *   T[token] --> V{verify<br/>HS256 / iss / aud=api / exp / iat}
 *   V -->|期限切れ| X[InvalidTokenError expired]
 *   V -->|それ以外の失敗| Y[InvalidTokenError invalid]
 *   V -->|成功| S{sub / fam の形}
 *   S -->|違う| Y
 *   S -->|正しい| U[userId / deviceId]
 * ```
 *
 * @param input.token - Cookie から取り出したアクセストークン
 * @returns `{ userId, deviceId }` を返す Effect
 * @throws InvalidTokenError 検証に失敗したとき（auth ミドルウェアがリフレッシュを試す）
 */
export function verifyAccessToken(input: z.infer<typeof VerifyAccessTokenInput>) {
  const { token } = input
  return Effect.gen(function* () {
    const payload = yield* Effect.tryPromise({
      try: () =>
        verify(token, env.JWT_SECRET, { alg: JWT_ALG, iss: JWT_ISSUER, aud: JWT_ACCESS_AUDIENCE }),
      catch: (cause) =>
        new InvalidTokenError({
          reason: cause instanceof JwtTokenExpired ? 'expired' : 'invalid',
          cause,
        }),
    })
    const claims = AccessClaims.safeParse(payload)
    if (!claims.success) {
      return yield* Effect.fail(new InvalidTokenError({ reason: 'invalid', cause: claims.error }))
    }
    return { userId: claims.data.sub, deviceId: claims.data.fam } as const
  })
}

const VerifyRefreshTokenInput = z
  .object({
    token: z.string().meta({
      description: 'Cookie から取り出したリフレッシュトークン（JWT 文字列）。',
      example: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig',
    }),
  })
  .readonly()
  .meta({
    description: 'リフレッシュトークンを検証する入力',
    example: { token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig' },
  })

const RefreshClaims = z
  .object({
    sub: z
      .cuid2()
      .length(24)
      .brand<'UserId'>()
      .meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    fam: z
      .string()
      .min(1)
      .brand<'DeviceId'>()
      .meta({ description: '端末の系列 ID。', example: 'rf9a2b3c4d5e6f7g8h9i0j1k' }),
    jti: z
      .string()
      .min(1)
      .meta({ description: 'このトークンの ID。', example: 'jt9a2b3c4d5e6f7g8h9i0j1k' }),
  })
  .readonly()
  .meta({ description: 'リフレッシュトークンから取り出すクレーム' })

/**
 * リフレッシュトークンを検証し、ユーザー ID・端末の系列 ID・トークンの ID を返す。D1 には触れないので、
 * ER 図・SQL の代わりに処理の流れを図にする。取り消されていないかは、呼び出し側（usecase）が refresh_tokens で確かめる。
 *
 * ```mermaid
 * flowchart TD
 *   T[token] --> V{verify<br/>HS256 / iss / aud=refresh / exp / iat}
 *   V -->|失敗| Y[InvalidTokenError]
 *   V -->|成功| C{sub / fam / jti の形}
 *   C -->|違う| Y
 *   C -->|正しい| R[userId / familyId / jti]
 * ```
 *
 * @param input.token - Cookie から取り出したリフレッシュトークン
 * @returns `{ userId, familyId, jti }` を返す Effect
 * @throws InvalidTokenError 検証に失敗したとき（→ 401）
 */
export function verifyRefreshToken(input: z.infer<typeof VerifyRefreshTokenInput>) {
  const { token } = input
  return Effect.gen(function* () {
    const payload = yield* Effect.tryPromise({
      try: () =>
        verify(token, env.JWT_SECRET, { alg: JWT_ALG, iss: JWT_ISSUER, aud: JWT_REFRESH_AUDIENCE }),
      catch: (cause) =>
        new InvalidTokenError({
          reason: cause instanceof JwtTokenExpired ? 'expired' : 'invalid',
          cause,
        }),
    })
    const claims = RefreshClaims.safeParse(payload)
    if (!claims.success) {
      return yield* Effect.fail(new InvalidTokenError({ reason: 'invalid', cause: claims.error }))
    }
    return { userId: claims.data.sub, familyId: claims.data.fam, jti: claims.data.jti } as const
  })
}

const SignMfaTokenInput = z
  .object({
    userId: z.string().meta({
      description: 'パスワードを確かめたユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    step: z.enum(['setup', 'verify']).meta({
      description: '次の手順。setup は認証アプリの設定、verify はコードの入力。',
      example: 'verify',
    }),
  })
  .readonly()
  .meta({
    description: '2 段階目待ちのトークンに署名する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', step: 'verify' },
  })

/**
 * 2 段階目待ちのトークン（JWT）に署名する。パスワードを確かめたあと、2 段階目が終わるまでだけ使う。
 * D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * aud を 2 段階目用に分けるので、アクセストークンとしては使えない（このトークンだけではログインしたことにならない）。
 *
 * ```mermaid
 * flowchart LR
 *   I[userId / step] --> C[sub / iss / aud=mfa / step<br/>iat = 今 / exp = 今 + 10 分] --> S[sign<br/>JWT_SECRET / HS256] --> T[JWT 文字列]
 * ```
 *
 * @param input.userId - パスワードを確かめたユーザーの ID
 * @param input.step - 次の手順（setup / verify）
 * @returns 署名済みの JWT 文字列を返す Effect（失敗しない）
 */
export function signMfaToken(input: z.infer<typeof SignMfaTokenInput>) {
  const { userId, step } = input
  return Effect.promise(() => {
    const now = Math.floor(Date.now() / 1000)
    return sign(
      {
        sub: userId,
        iss: JWT_ISSUER,
        aud: JWT_MFA_AUDIENCE,
        step,
        iat: now,
        exp: now + MFA_TOKEN_TTL_SEC,
      },
      env.JWT_SECRET,
      JWT_ALG,
    )
  })
}

const VerifyMfaTokenInput = z
  .object({
    token: z.string().meta({
      description: 'Cookie から取り出した 2 段階目待ちのトークン（JWT 文字列）。',
      example: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig',
    }),
  })
  .readonly()
  .meta({
    description: '2 段階目待ちのトークンを検証する入力',
    example: { token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ejRhOTh4eGF0OTZpd3M5em1icmdqM2EifQ.sig' },
  })

const MfaClaims = z
  .object({
    sub: z
      .cuid2()
      .length(24)
      .brand<'UserId'>()
      .meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    step: z.enum(['setup', 'verify']).meta({ description: '次の手順。', example: 'verify' }),
  })
  .readonly()
  .meta({ description: '2 段階目待ちのトークンから取り出すクレーム' })

/**
 * 2 段階目待ちのトークンを検証し、ユーザー ID と次の手順を返す。D1 には触れないので、
 * ER 図・SQL の代わりに処理の流れを図にする。
 *
 * ```mermaid
 * flowchart TD
 *   T[token] --> V{verify<br/>HS256 / iss / aud=mfa / exp / iat}
 *   V -->|失敗| Y[InvalidTokenError]
 *   V -->|成功| C{sub / step の形}
 *   C -->|違う| Y
 *   C -->|正しい| R[userId / step]
 * ```
 *
 * @param input.token - Cookie から取り出した 2 段階目待ちのトークン
 * @returns `{ userId, step }` を返す Effect
 * @throws InvalidTokenError 検証に失敗したとき（→ 401。パスワードからやり直す）
 */
export function verifyMfaToken(input: z.infer<typeof VerifyMfaTokenInput>) {
  const { token } = input
  return Effect.gen(function* () {
    const payload = yield* Effect.tryPromise({
      try: () =>
        verify(token, env.JWT_SECRET, { alg: JWT_ALG, iss: JWT_ISSUER, aud: JWT_MFA_AUDIENCE }),
      catch: (cause) =>
        new InvalidTokenError({
          reason: cause instanceof JwtTokenExpired ? 'expired' : 'invalid',
          cause,
        }),
    })
    const claims = MfaClaims.safeParse(payload)
    if (!claims.success) {
      return yield* Effect.fail(new InvalidTokenError({ reason: 'invalid', cause: claims.error }))
    }
    return { userId: claims.data.sub, step: claims.data.step } as const
  })
}
