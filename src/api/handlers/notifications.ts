import type { RouteHandler } from '@hono/zod-openapi'
import { Effect, Match } from 'effect'

import type { Env } from '@/api/lib'
import type {
  deleteNotificationsRoute,
  getNotificationsRoute,
  postNotificationsReadRoute,
} from '@/api/routes'
import { NotificationPageSchema } from '@/api/routes'
import * as NotificationUseCase from '@/api/usecases'

/**
 * `GET /notifications` ハンドラ。ログイン中ユーザー宛ての通知を 1 ページ分、未読の数と次のページのカーソルを付けて返す。
 *
 * エラーの対応: DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /notifications?cursor=&rows=
 *   H->>U: readNotifications（userId = c.var.user.id）
 *   alt 成功
 *     U-->>H: { items, nextCursor, unreadCount }
 *     H-->>C: 200 NotificationPage
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は NotificationPageSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getNotificationsRouteHandler: RouteHandler<typeof getNotificationsRoute, Env> = (
  c,
) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('query')
  return Effect.runPromise(
    Effect.matchEffect(NotificationUseCase.readNotifications({ userId: viewerId, ...data }), {
      onSuccess: (value) => Effect.succeed(c.json(NotificationPageSchema.parse(value), 200)),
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
 * `DELETE /notifications` ハンドラ。ログイン中ユーザー宛ての通知をすべて削除し、204 を返す。
 *
 * エラーの対応: DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: DELETE /notifications
 *   H->>U: deleteNotifications（userId = c.var.user.id）
 *   alt 成功
 *     U-->>H: 完了
 *     H-->>C: 204 No Content
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 * ```
 */
export const deleteNotificationsRouteHandler: RouteHandler<typeof deleteNotificationsRoute, Env> = (
  c,
) => {
  const viewerId = c.var.user.id
  return Effect.runPromise(
    Effect.matchEffect(NotificationUseCase.deleteNotifications({ userId: viewerId }), {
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

/**
 * `POST /notifications/read` ハンドラ。ログイン中ユーザー宛ての通知をすべて既読にし、204 を返す。
 *
 * エラーの対応: DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /notifications/read
 *   H->>U: updateNotificationsRead（userId = c.var.user.id）
 *   alt 成功
 *     U-->>H: 完了
 *     H-->>C: 204 No Content
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 * ```
 */
export const postNotificationsReadRouteHandler: RouteHandler<
  typeof postNotificationsReadRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  return Effect.runPromise(
    Effect.matchEffect(NotificationUseCase.updateNotificationsRead({ userId: viewerId }), {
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
