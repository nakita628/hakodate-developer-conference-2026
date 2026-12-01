import type { RouteHandler } from '@hono/zod-openapi'
import { Effect, Match } from 'effect'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'

import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_TTL_SEC,
  MFA_TOKEN_COOKIE,
  MFA_TOKEN_TTL_SEC,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_TTL_SEC,
} from '@/api/constants'
import type { Env } from '@/api/lib'
import type {
  deleteAuthDevicesIdRoute,
  getAuthDevicesRoute,
  getAuthMeRoute,
  postAuthLoginRoute,
  postAuthLogoutAllRoute,
  postAuthLogoutRoute,
  postAuthSignupRoute,
  postAuthTotpConfirmRoute,
  postAuthTotpRecoveryCodesRoute,
  postAuthTotpSetupRoute,
  postAuthTotpVerifyRoute,
} from '@/api/routes'
import {
  AuthUserSchema,
  DeviceListSchema,
  RecoveryCodesSchema,
  TotpEnrollmentSchema,
  TotpSetupSchema,
  TwoFactorChallengeSchema,
} from '@/api/routes'
import * as AuthUseCase from '@/api/usecases'

/**
 * `POST /auth/signup` ハンドラ。新規ユーザーを登録し、JWT を Cookie に入れて、作成したユーザーを 201 で返す。
 *
 * エラーの対応: ConflictError → 409 / TooManyRequestsError → 429 / DatabaseError → 503。
 * エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /auth/signup { username, fullName, email, password }
 *   H->>U: createUser（clientIp = c.var.clientIp）
 *   alt 登録に成功
 *     U-->>H: authUser, token
 *     Note over H: setCookie（2 段階目待ち __Host-mfa、10 分。HttpOnly / Secure / SameSite=Strict）
 *     H-->>C: 201 Created AuthUser
 *   else ユーザー名かメールアドレスが使用済み（確認の後に登録された競合も含む）
 *     U-->>H: ConflictError
 *     H-->>C: 409 Conflict
 *   else 同じ IP アドレスからの作成が多すぎる
 *     U-->>H: TooManyRequestsError
 *     H-->>C: 429 Too Many Requests（Retry-After）
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は AuthUserSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const postAuthSignupRouteHandler: RouteHandler<typeof postAuthSignupRoute, Env> = (c) => {
  const data = c.req.valid('json')
  return Effect.runPromise(
    Effect.matchEffect(AuthUseCase.createUser({ ...data, clientIp: c.var.clientIp }), {
      onSuccess: ({ step, mfaToken }) => {
        setCookie(c, MFA_TOKEN_COOKIE, mfaToken, {
          prefix: 'host',
          httpOnly: true,
          secure: true,
          sameSite: 'Strict',
          path: '/',
          maxAge: MFA_TOKEN_TTL_SEC,
        })
        return Effect.succeed(c.json(TwoFactorChallengeSchema.parse({ step }), 201))
      },
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('ConflictError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/conflict',
                  title: 'Conflict',
                  status: 409,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                409,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('TooManyRequestsError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/too-many-requests',
                  title: 'Too Many Requests',
                  status: 429,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                429,
                {
                  'Content-Type': 'application/problem+json',
                  'Retry-After': String(error.retryAfterSec),
                },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `POST /auth/login` ハンドラ。ユーザー名とパスワードを確かめ、JWT を Cookie に入れて、ユーザーを 200 で返す。
 *
 * エラーの対応: UnauthorizedError → 401 / TooManyRequestsError → 429 / DatabaseError → 503。
 * エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /auth/login { username, password }
 *   H->>U: createLogin（clientIp = c.var.clientIp）
 *   alt 認証に成功
 *     U-->>H: authUser, token
 *     Note over H: setCookie（2 段階目待ち __Host-mfa、10 分。HttpOnly / Secure / SameSite=Strict）
 *     H-->>C: 200 OK AuthUser
 *   else ユーザーがいない、またはパスワード不一致
 *     U-->>H: UnauthorizedError
 *     H-->>C: 401 Unauthorized
 *   else 試行が多すぎる
 *     U-->>H: TooManyRequestsError
 *     H-->>C: 429 Too Many Requests（Retry-After）
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は AuthUserSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const postAuthLoginRouteHandler: RouteHandler<typeof postAuthLoginRoute, Env> = (c) => {
  const data = c.req.valid('json')
  return Effect.runPromise(
    Effect.matchEffect(AuthUseCase.createLogin({ ...data, clientIp: c.var.clientIp }), {
      onSuccess: ({ step, mfaToken }) => {
        setCookie(c, MFA_TOKEN_COOKIE, mfaToken, {
          prefix: 'host',
          httpOnly: true,
          secure: true,
          sameSite: 'Strict',
          path: '/',
          maxAge: MFA_TOKEN_TTL_SEC,
        })
        return Effect.succeed(c.json(TwoFactorChallengeSchema.parse({ step }), 200))
      },
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('UnauthorizedError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/unauthorized',
                  title: 'Unauthorized',
                  status: 401,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                401,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('TooManyRequestsError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/too-many-requests',
                  title: 'Too Many Requests',
                  status: 429,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                429,
                {
                  'Content-Type': 'application/problem+json',
                  'Retry-After': String(error.retryAfterSec),
                },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `POST /auth/logout` ハンドラ。この端末のログインを取り消し（リフレッシュトークンの系列）、2 つの Cookie を消す。
 * 常に 204 を返す（取り消しに失敗しても Cookie は消す）。公開パスなので、未ログインで呼んでもエラーにならない。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /auth/logout
 *   H->>U: deleteSession（Cookie のリフレッシュトークン）
 *   Note over H: deleteCookie（アクセス・リフレッシュ）
 *   H-->>C: 204 No Content
 * ```
 */
export const postAuthLogoutRouteHandler: RouteHandler<typeof postAuthLogoutRoute, Env> = async (
  c,
) => {
  await Effect.runPromise(
    AuthUseCase.deleteSession({ refreshToken: getCookie(c, REFRESH_TOKEN_COOKIE, 'host') ?? null }),
  )
  deleteCookie(c, ACCESS_TOKEN_COOKIE, { prefix: 'host', path: '/', secure: true })
  deleteCookie(c, REFRESH_TOKEN_COOKIE, { prefix: 'host', path: '/', secure: true })
  return c.body(null, 204)
}

/**
 * `GET /auth/me` ハンドラ。ログイン中ユーザー自身の情報を返す。
 *
 * エラーの対応: NotFoundError → 404（JWT は有効だがユーザーが削除済み）/ DatabaseError → 503。
 * エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /auth/me
 *   H->>U: readMe（userId = c.var.user.id）
 *   alt ユーザーが見つかった
 *     U-->>H: AuthUser
 *     H-->>C: 200 OK AuthUser
 *   else ユーザーが存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は AuthUserSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getAuthMeRouteHandler: RouteHandler<typeof getAuthMeRoute, Env> = (c) => {
  return Effect.runPromise(
    Effect.matchEffect(AuthUseCase.readMe({ userId: c.var.user.id }), {
      onSuccess: (value) => Effect.succeed(c.json(AuthUserSchema.parse(value), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `POST /auth/logout-all` ハンドラ。すべての端末のログインを取り消し、この端末の 2 つの Cookie を消す。
 *
 * エラーの対応: DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /auth/logout-all
 *   H->>U: deleteSessions（userId = c.var.user.id）
 *   alt 成功
 *     Note over H: deleteCookie（アクセス・リフレッシュ）
 *     H-->>C: 204 No Content
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     H-->>C: 503 Service Unavailable
 *   end
 * ```
 */
export const postAuthLogoutAllRouteHandler: RouteHandler<typeof postAuthLogoutAllRoute, Env> = (
  c,
) =>
  Effect.runPromise(
    Effect.matchEffect(AuthUseCase.deleteSessions({ userId: c.var.user.id }), {
      onSuccess: () => {
        deleteCookie(c, ACCESS_TOKEN_COOKIE, { prefix: 'host', path: '/', secure: true })
        deleteCookie(c, REFRESH_TOKEN_COOKIE, { prefix: 'host', path: '/', secure: true })
        return Effect.succeed(c.body(null, 204))
      },
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )

/**
 * `POST /auth/totp/setup` ハンドラ。2 段階認証の設定を始め、認証アプリに登録する情報を返す。
 *
 * エラーの対応: InvalidTokenError → 401（ユーザーがいない。2 段階目待ちの Cookie がない・使えないときは、mfa ミドルウェアが先に 401 を返す）/ ConflictError → 409（設定済み）/
 * DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /auth/totp/setup（Cookie __Host-mfa）
 *   H->>U: createTotpSetup
 *   alt 成功
 *     H-->>C: 200 TotpSetup（secret / uri）
 *   else 2 段階目待ちのトークンが使えない
 *     H-->>C: 401
 *   else 設定済み
 *     H-->>C: 409
 *   else D1 の障害
 *     H-->>C: 503
 *   end
 *   Note over H: 成功時は TotpSetupSchema.parse でレスポンスを検証する
 * ```
 */
export const postAuthTotpSetupRouteHandler: RouteHandler<typeof postAuthTotpSetupRoute, Env> = (
  c,
) =>
  Effect.runPromise(
    Effect.matchEffect(AuthUseCase.createTotpSetup({ userId: c.var.mfaUser.id }), {
      onSuccess: (value) => Effect.succeed(c.json(TotpSetupSchema.parse(value), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('InvalidTokenError', () =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/unauthorized',
                  title: 'Unauthorized',
                  status: 401,
                  detail: 'もう一度ログインしてください',
                  instance: c.req.path,
                } as const,
                401,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('ConflictError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/conflict',
                  title: 'Conflict',
                  status: 409,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                409,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )

/**
 * `POST /auth/totp/confirm` ハンドラ。2 段階認証の設定を終え、ログインさせる（アクセス・リフレッシュの Cookie を設定し、
 * 2 段階目待ちの Cookie を消す）。リカバリーコードは、この応答でだけ返す。
 *
 * エラーの対応: InvalidTokenError → 401 / UnauthorizedError → 401（コードが違う）/ BadRequestError → 400 /
 * TooManyRequestsError → 429 / DatabaseError → 503。エラーは RFC 9457 の problem document で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /auth/totp/confirm { code }（Cookie __Host-mfa）
 *   H->>U: createTotpEnrollment（clientIp / userAgent）
 *   alt 成功
 *     Note over H: setCookie（アクセス・リフレッシュ）/ deleteCookie（mfa）
 *     H-->>C: 200 TotpEnrollment（user / recoveryCodes）
 *   else コードが違う・トークンが使えない
 *     H-->>C: 401
 *   else 設定を始めていない
 *     H-->>C: 400
 *   else 試行が多すぎる
 *     H-->>C: 429
 *   else D1 の障害
 *     H-->>C: 503
 *   end
 *   Note over H: 成功時は TotpEnrollmentSchema.parse でレスポンスを検証する
 * ```
 */
export const postAuthTotpConfirmRouteHandler: RouteHandler<typeof postAuthTotpConfirmRoute, Env> = (
  c,
) => {
  const data = c.req.valid('json')
  return Effect.runPromise(
    Effect.matchEffect(
      AuthUseCase.createTotpEnrollment({
        userId: c.var.mfaUser.id,
        code: data.code,
        clientIp: c.var.clientIp,
        userAgent: c.var.userAgent,
      }),
      {
        onSuccess: ({ authUser, recoveryCodes, accessToken, refreshToken }) => {
          setCookie(c, ACCESS_TOKEN_COOKIE, accessToken, {
            prefix: 'host',
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            path: '/',
            maxAge: ACCESS_TOKEN_TTL_SEC,
          })
          setCookie(c, REFRESH_TOKEN_COOKIE, refreshToken, {
            prefix: 'host',
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            path: '/',
            maxAge: REFRESH_TOKEN_TTL_SEC,
          })
          deleteCookie(c, MFA_TOKEN_COOKIE, { prefix: 'host', path: '/', secure: true })
          return Effect.succeed(
            c.json(TotpEnrollmentSchema.parse({ user: authUser, recoveryCodes }), 200),
          )
        },
        onFailure: (error) =>
          Match.value(error).pipe(
            Match.tag('InvalidTokenError', () =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/unauthorized',
                    title: 'Unauthorized',
                    status: 401,
                    detail: 'もう一度ログインしてください',
                    instance: c.req.path,
                  } as const,
                  401,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('UnauthorizedError', (error) =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/unauthorized',
                    title: 'Unauthorized',
                    status: 401,
                    detail: error.message,
                    instance: c.req.path,
                  } as const,
                  401,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('BadRequestError', (error) =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/bad-request',
                    title: 'Bad Request',
                    status: 400,
                    detail: error.message,
                    instance: c.req.path,
                  } as const,
                  400,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('TooManyRequestsError', (error) =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/too-many-requests',
                    title: 'Too Many Requests',
                    status: 429,
                    detail: error.message,
                    instance: c.req.path,
                  } as const,
                  429,
                  {
                    'Content-Type': 'application/problem+json',
                    'Retry-After': String(error.retryAfterSec),
                  },
                ),
              ),
            ),
            Match.tag('DatabaseError', (error) =>
              Effect.logError('database error', error.cause).pipe(
                Effect.as(
                  c.json(
                    {
                      type: '/problems/service-unavailable',
                      title: 'Service Unavailable',
                      status: 503,
                      detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                      instance: c.req.path,
                    } as const,
                    503,
                    { 'Content-Type': 'application/problem+json' },
                  ),
                ),
              ),
            ),
            Match.exhaustive,
          ),
      },
    ),
  )
}

/**
 * `POST /auth/totp/verify` ハンドラ。2 段階目のコード（6 桁かリカバリーコード）を確かめてログインさせる
 * （アクセス・リフレッシュの Cookie を設定し、2 段階目待ちの Cookie を消す）。
 *
 * エラーの対応: InvalidTokenError → 401 / UnauthorizedError → 401（コードが違う・使用済み）/
 * TooManyRequestsError → 429 / DatabaseError → 503。エラーは RFC 9457 の problem document で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /auth/totp/verify { code }（Cookie __Host-mfa）
 *   H->>U: createTotpSession（clientIp / userAgent）
 *   alt 成功
 *     Note over H: setCookie（アクセス・リフレッシュ）/ deleteCookie（mfa）
 *     H-->>C: 200 AuthUser
 *   else コードが違う・トークンが使えない
 *     H-->>C: 401
 *   else 試行が多すぎる
 *     H-->>C: 429
 *   else D1 の障害
 *     H-->>C: 503
 *   end
 *   Note over H: 成功時は AuthUserSchema.parse でレスポンスを検証する
 * ```
 */
export const postAuthTotpVerifyRouteHandler: RouteHandler<typeof postAuthTotpVerifyRoute, Env> = (
  c,
) => {
  const data = c.req.valid('json')
  return Effect.runPromise(
    Effect.matchEffect(
      AuthUseCase.createTotpSession({
        userId: c.var.mfaUser.id,
        code: data.code,
        clientIp: c.var.clientIp,
        userAgent: c.var.userAgent,
      }),
      {
        onSuccess: ({ authUser, accessToken, refreshToken }) => {
          setCookie(c, ACCESS_TOKEN_COOKIE, accessToken, {
            prefix: 'host',
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            path: '/',
            maxAge: ACCESS_TOKEN_TTL_SEC,
          })
          setCookie(c, REFRESH_TOKEN_COOKIE, refreshToken, {
            prefix: 'host',
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            path: '/',
            maxAge: REFRESH_TOKEN_TTL_SEC,
          })
          deleteCookie(c, MFA_TOKEN_COOKIE, { prefix: 'host', path: '/', secure: true })
          return Effect.succeed(c.json(AuthUserSchema.parse(authUser), 200))
        },
        onFailure: (error) =>
          Match.value(error).pipe(
            Match.tag('InvalidTokenError', () =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/unauthorized',
                    title: 'Unauthorized',
                    status: 401,
                    detail: 'もう一度ログインしてください',
                    instance: c.req.path,
                  } as const,
                  401,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('UnauthorizedError', (error) =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/unauthorized',
                    title: 'Unauthorized',
                    status: 401,
                    detail: error.message,
                    instance: c.req.path,
                  } as const,
                  401,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('TooManyRequestsError', (error) =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/too-many-requests',
                    title: 'Too Many Requests',
                    status: 429,
                    detail: error.message,
                    instance: c.req.path,
                  } as const,
                  429,
                  {
                    'Content-Type': 'application/problem+json',
                    'Retry-After': String(error.retryAfterSec),
                  },
                ),
              ),
            ),
            Match.tag('DatabaseError', (error) =>
              Effect.logError('database error', error.cause).pipe(
                Effect.as(
                  c.json(
                    {
                      type: '/problems/service-unavailable',
                      title: 'Service Unavailable',
                      status: 503,
                      detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                      instance: c.req.path,
                    } as const,
                    503,
                    { 'Content-Type': 'application/problem+json' },
                  ),
                ),
              ),
            ),
            Match.exhaustive,
          ),
      },
    ),
  )
}

/**
 * `POST /auth/totp/recovery-codes` ハンドラ。現在のパスワードと 2 段階認証のコードで本人を確かめ、
 * リカバリーコードを作り直して返す。
 *
 * エラーの対応: ReauthenticationError → 403（パスワードかコードが違う。どちらかを field で返す）/ TooManyRequestsError → 429 / DatabaseError → 503。
 * エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /auth/totp/recovery-codes { currentPassword, secondFactorCode }
 *   H->>U: updateRecoveryCodes（userId = c.var.user.id）
 *   alt 成功
 *     H-->>C: 200 RecoveryCodes
 *   else パスワードかコードが一致しない
 *     U-->>H: ReauthenticationError
 *     H-->>C: 403 Forbidden（field）
 *   else コードの入力が多すぎる
 *     U-->>H: TooManyRequestsError
 *     H-->>C: 429 Too Many Requests（Retry-After）
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     H-->>C: 503 Service Unavailable
 *   end
 * ```
 */
export const postAuthTotpRecoveryCodesRouteHandler: RouteHandler<
  typeof postAuthTotpRecoveryCodesRoute,
  Env
> = (c) => {
  const data = c.req.valid('json')
  return Effect.runPromise(
    Effect.matchEffect(AuthUseCase.updateRecoveryCodes({ userId: c.var.user.id, ...data }), {
      onSuccess: (recoveryCodes) =>
        Effect.succeed(c.json(RecoveryCodesSchema.parse({ recoveryCodes }), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('ReauthenticationError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/reauthentication-failed',
                  title: 'Forbidden',
                  status: 403,
                  detail: error.message,
                  instance: c.req.path,
                  field: error.field,
                } as const,
                403,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('TooManyRequestsError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/too-many-requests',
                  title: 'Too Many Requests',
                  status: 429,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                429,
                {
                  'Content-Type': 'application/problem+json',
                  'Retry-After': String(error.retryAfterSec),
                },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `GET /auth/devices` ハンドラ。ログイン中の端末の一覧を返す。アクセストークンに入っている端末の ID（`c.var.user.deviceId`）で、この端末を見分ける。
 *
 * エラーの対応: DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /auth/devices（Cookie __Host-refresh）
 *   H->>U: readDevices（userId = c.var.user.id）
 *   alt 成功
 *     H-->>C: 200 DeviceList
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     H-->>C: 503 Service Unavailable
 *   end
 * ```
 */
export const getAuthDevicesRouteHandler: RouteHandler<typeof getAuthDevicesRoute, Env> = (c) =>
  Effect.runPromise(
    Effect.matchEffect(
      AuthUseCase.readDevices({
        userId: c.var.user.id,
        deviceId: c.var.user.deviceId,
      }),
      {
        onSuccess: (devices) => Effect.succeed(c.json(DeviceListSchema.parse(devices), 200)),
        onFailure: (error) =>
          Match.value(error).pipe(
            Match.tag('DatabaseError', (error) =>
              Effect.logError('database error', error.cause).pipe(
                Effect.as(
                  c.json(
                    {
                      type: '/problems/service-unavailable',
                      title: 'Service Unavailable',
                      status: 503,
                      detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                      instance: c.req.path,
                    } as const,
                    503,
                    { 'Content-Type': 'application/problem+json' },
                  ),
                ),
              ),
            ),
            Match.exhaustive,
          ),
      },
    ),
  )

/**
 * `DELETE /auth/devices/{id}` ハンドラ。選んだ端末をログアウトさせる（冪等。ほかの人の端末なら何もしない）。
 *
 * エラーの対応: DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: DELETE /auth/devices/{id}
 *   H->>U: deleteDevice（userId = c.var.user.id）
 *   alt 成功
 *     H-->>C: 204 No Content
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     H-->>C: 503 Service Unavailable
 *   end
 * ```
 */
export const deleteAuthDevicesIdRouteHandler: RouteHandler<typeof deleteAuthDevicesIdRoute, Env> = (
  c,
) => {
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(AuthUseCase.deleteDevice({ userId: c.var.user.id, deviceId: data.id }), {
      onSuccess: () => Effect.succeed(c.body(null, 204)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}
