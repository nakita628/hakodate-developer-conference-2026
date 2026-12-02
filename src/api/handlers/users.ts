import type { RouteHandler } from '@hono/zod-openapi'
import { Effect, Match } from 'effect'
import { deleteCookie, setCookie } from 'hono/cookie'

import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_TTL_SEC,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_TTL_SEC,
} from '@/api/constants'
import type { Env } from '@/api/lib'
import type {
  deleteUsersMeRoute,
  deleteUsersUsernameFollowRoute,
  getUsersRoute,
  getUsersSuggestedRoute,
  getUsersUsernameFollowersRoute,
  getUsersUsernameFollowingRoute,
  getUsersUsernameRoute,
  patchUsersMeRoute,
  putUsersUsernameFollowRoute,
} from '@/api/routes'
import {
  AuthUserSchema,
  UserProfileListSchema,
  UserProfilePageSchema,
  UserProfileSchema,
  UserSummaryListSchema,
} from '@/api/routes'
import * as UserUseCase from '@/api/usecases'

/**
 * `GET /users?q=` ハンドラ。ユーザー名の先頭が q に一致するユーザーの一覧を返す（メンションの補完の候補）。
 *
 * エラーの対応: DatabaseError → 503。一致するユーザーがいなければ空配列で 200 になる。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /users?q=
 *   H->>U: readUsers（q → prefix）
 *   alt 成功
 *     U-->>H: UserSummary[]
 *     H-->>C: 200 UserSummary[]
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は UserSummaryListSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getUsersRouteHandler: RouteHandler<typeof getUsersRoute, Env> = (c) => {
  const data = c.req.valid('query')
  return Effect.runPromise(
    Effect.matchEffect(UserUseCase.readUsers({ prefix: data.q }), {
      onSuccess: (value) => Effect.succeed(c.json(UserSummaryListSchema.parse(value), 200)),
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

/**
 * `GET /users/suggested` ハンドラ。ログイン中ユーザーへのおすすめユーザーの一覧を返す。
 *
 * エラーの対応: DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /users/suggested
 *   H->>U: readSuggestedUsers（viewerId = c.var.user.id）
 *   alt 成功
 *     U-->>H: UserProfile[]
 *     H-->>C: 200 UserProfile[]
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は UserProfileListSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getUsersSuggestedRouteHandler: RouteHandler<typeof getUsersSuggestedRoute, Env> = (
  c,
) => {
  const viewerId = c.var.user.id
  return Effect.runPromise(
    Effect.matchEffect(UserUseCase.readSuggestedUsers({ viewerId }), {
      onSuccess: (value) => Effect.succeed(c.json(UserProfileListSchema.parse(value), 200)),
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

/**
 * `GET /users/{username}` ハンドラ。ユーザーのプロフィールを 1 件返す（ログイン中ユーザーがフォロー中かも含む）。
 *
 * エラーの対応: NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /users/{username}
 *   H->>U: readUser（viewerId = c.var.user.id）
 *   alt ユーザーが見つかった
 *     U-->>H: UserProfile
 *     H-->>C: 200 UserProfile
 *   else ユーザーが存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は UserProfileSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getUsersUsernameRouteHandler: RouteHandler<typeof getUsersUsernameRoute, Env> = (
  c,
) => {
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(UserUseCase.readUser({ username: data.username, viewerId: c.var.user.id }), {
      onSuccess: (value) => Effect.succeed(c.json(UserProfileSchema.parse(value), 200)),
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
 * `PATCH /users/me` ハンドラ。ログイン中ユーザー自身のプロフィール（multipart/form-data）を更新して返す。
 *
 * エラーの対応: BadRequestError → 400 / ReauthenticationError → 403（現在のパスワードか 2 段階認証のコードが違う。どちらかを field で返す）/
 * NotFoundError → 404 / TooManyRequestsError → 429 / StorageError → 503 / DatabaseError → 503。
 * エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: PATCH /users/me（form）
 *   H->>U: updateMe（userId = c.var.user.id、clientIp / userAgent）
 *   alt 更新に成功
 *     U-->>H: authUser / tokens
 *     Note over H: パスワードを変えたら（tokens あり）、新しいトークンを setCookie
 *     H-->>C: 200 AuthUser
 *   else パスワードの片方だけが送られた
 *     U-->>H: BadRequestError
 *     H-->>C: 400 Bad Request
 *   else 現在のパスワードか 2 段階認証のコードが一致しない
 *     U-->>H: ReauthenticationError
 *     H-->>C: 403 Forbidden（field）
 *   else コードの入力が多すぎる
 *     U-->>H: TooManyRequestsError
 *     H-->>C: 429 Too Many Requests（Retry-After）
 *   else ユーザーが存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else R2 の障害（画像の保存に失敗）
 *     U-->>H: StorageError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は AuthUserSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const patchUsersMeRouteHandler: RouteHandler<typeof patchUsersMeRoute, Env> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('form')
  return Effect.runPromise(
    Effect.matchEffect(
      UserUseCase.updateMe({
        userId: viewerId,
        ...data,
        clientIp: c.var.clientIp,
        userAgent: c.var.userAgent,
      }),
      {
        onSuccess: ({ authUser, tokens }) => {
          if (tokens !== null) {
            setCookie(c, ACCESS_TOKEN_COOKIE, tokens.accessToken, {
              prefix: 'host',
              httpOnly: true,
              secure: true,
              sameSite: 'Strict',
              path: '/',
              maxAge: ACCESS_TOKEN_TTL_SEC,
            })
            setCookie(c, REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
              prefix: 'host',
              httpOnly: true,
              secure: true,
              sameSite: 'Strict',
              path: '/',
              maxAge: REFRESH_TOKEN_TTL_SEC,
            })
          }
          return Effect.succeed(c.json(AuthUserSchema.parse(authUser), 200))
        },
        onFailure: (error) =>
          Match.value(error).pipe(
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
            Match.tag('StorageError', (error) =>
              Effect.logError('storage error', error.cause).pipe(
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
 * `PUT /users/{username}/follow` ハンドラ。対象ユーザーをフォローし、そのプロフィールを返す（冪等）。
 *
 * エラーの対応: NotFoundError → 404 / ForeignKeyConstraintError → 404 / ConflictError → 409（自分自身）/ DatabaseError → 503。
 * エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: PUT /users/{username}/follow
 *   H->>U: createFollow（followerId = c.var.user.id）
 *   alt フォローに成功（フォロー済みでも同じ）
 *     U-->>H: UserProfile
 *     H-->>C: 200 UserProfile
 *   else ユーザーが存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else 書き込みの直前にどちらかのアカウントが削除された（外部キー違反）
 *     U-->>H: ForeignKeyConstraintError
 *     H-->>C: 404 Not Found（ユーザーが見つかりません）
 *   else 自分自身をフォローしようとした
 *     U-->>H: ConflictError
 *     H-->>C: 409 Conflict
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は UserProfileSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const putUsersUsernameFollowRouteHandler: RouteHandler<
  typeof putUsersUsernameFollowRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(
      UserUseCase.createFollow({ followerId: viewerId, username: data.username }),
      {
        onSuccess: (value) => Effect.succeed(c.json(UserProfileSchema.parse(value), 200)),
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
            Match.tag('ForeignKeyConstraintError', () =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/not-found',
                    title: 'Not Found',
                    status: 404,
                    detail: 'ユーザーが見つかりません',
                    instance: c.req.path,
                  } as const,
                  404,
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
      },
    ),
  )
}

/**
 * `DELETE /users/{username}/follow` ハンドラ。対象ユーザーのフォローを解除し、そのプロフィールを返す（冪等）。
 *
 * エラーの対応: NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: DELETE /users/{username}/follow
 *   H->>U: deleteFollow（followerId = c.var.user.id）
 *   alt ユーザーが見つかった（フォローしていなくても同じ）
 *     U-->>H: UserProfile
 *     H-->>C: 200 UserProfile
 *   else ユーザーが存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は UserProfileSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const deleteUsersUsernameFollowRouteHandler: RouteHandler<
  typeof deleteUsersUsernameFollowRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(
      UserUseCase.deleteFollow({ followerId: viewerId, username: data.username }),
      {
        onSuccess: (value) => Effect.succeed(c.json(UserProfileSchema.parse(value), 200)),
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
      },
    ),
  )
}

/**
 * `DELETE /users/me` ハンドラ。ログイン中ユーザー自身のアカウントを削除する。成功したら JWT の Cookie を消して 204 を返す。
 *
 * エラーの対応: ReauthenticationError → 403（現在のパスワードか 2 段階認証のコードが違う。どちらかを field で返す）/ NotFoundError → 404 /
 * TooManyRequestsError → 429 / DatabaseError → 503。
 * R2 の画像の削除は usecase がベストエフォートで行うので、StorageError は返らない。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: DELETE /users/me { currentPassword, secondFactorCode }
 *   H->>U: deleteMe（userId = c.var.user.id）
 *   alt 成功
 *     U-->>H: void
 *     Note over H: deleteCookie（アクセス・リフレッシュ）
 *     H-->>C: 204 No Content
 *   else パスワードかコードが一致しない
 *     U-->>H: ReauthenticationError
 *     H-->>C: 403 Forbidden（field）
 *   else コードの入力が多すぎる
 *     U-->>H: TooManyRequestsError
 *     H-->>C: 429 Too Many Requests（Retry-After）
 *   else ユーザーが存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 * ```
 */
export const deleteUsersMeRouteHandler: RouteHandler<typeof deleteUsersMeRoute, Env> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('json')
  return Effect.runPromise(
    Effect.matchEffect(UserUseCase.deleteMe({ userId: viewerId, ...data }), {
      onSuccess: () => {
        deleteCookie(c, ACCESS_TOKEN_COOKIE, { prefix: 'host', path: '/', secure: true })
        deleteCookie(c, REFRESH_TOKEN_COOKIE, { prefix: 'host', path: '/', secure: true })
        return Effect.succeed(c.body(null, 204))
      },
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
 * `GET /users/{username}/followers` ハンドラ。このユーザーのフォロワーを 1 ページ分、次のページのカーソルを付けて返す。
 *
 * エラーの対応: NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /users/{username}/followers?cursor=&rows=
 *   H->>U: readFollows（relation = followers, viewerId = c.var.user.id）
 *   alt 成功
 *     U-->>H: { items, nextCursor }
 *     H-->>C: 200 UserProfilePage
 *   else ユーザーが存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は UserProfilePageSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getUsersUsernameFollowersRouteHandler: RouteHandler<
  typeof getUsersUsernameFollowersRoute,
  Env
> = (c) => {
  const data = { ...c.req.valid('param'), ...c.req.valid('query') }
  return Effect.runPromise(
    Effect.matchEffect(
      UserUseCase.readFollows({
        username: data.username,
        relation: 'followers',
        cursor: data.cursor,
        rows: data.rows,
        viewerId: c.var.user.id,
      }),
      {
        onSuccess: (value) => Effect.succeed(c.json(UserProfilePageSchema.parse(value), 200)),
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
      },
    ),
  )
}

/**
 * `GET /users/{username}/following` ハンドラ。このユーザーがフォロー中のユーザーを 1 ページ分、次のページのカーソルを付けて返す。
 *
 * エラーの対応: NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /users/{username}/following?cursor=&rows=
 *   H->>U: readFollows（relation = following, viewerId = c.var.user.id）
 *   alt 成功
 *     U-->>H: { items, nextCursor }
 *     H-->>C: 200 UserProfilePage
 *   else ユーザーが存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は UserProfilePageSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getUsersUsernameFollowingRouteHandler: RouteHandler<
  typeof getUsersUsernameFollowingRoute,
  Env
> = (c) => {
  const data = { ...c.req.valid('param'), ...c.req.valid('query') }
  return Effect.runPromise(
    Effect.matchEffect(
      UserUseCase.readFollows({
        username: data.username,
        relation: 'following',
        cursor: data.cursor,
        rows: data.rows,
        viewerId: c.var.user.id,
      }),
      {
        onSuccess: (value) => Effect.succeed(c.json(UserProfilePageSchema.parse(value), 200)),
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
      },
    ),
  )
}
