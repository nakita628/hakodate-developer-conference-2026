import type { RouteHandler } from '@hono/zod-openapi'
import { Effect, Match } from 'effect'

import type { Env } from '@/api/lib'
import type { getLinkPreviewRoute } from '@/api/routes'
import { LinkPreviewSchema } from '@/api/routes'
import * as LinkPreviewUseCase from '@/api/usecases'

/**
 * `GET /link-preview` ハンドラ。URL の Open Graph メタデータを取り、プレビューカード用に返す（要ログイン・ベストエフォート）。
 *
 * エラーの対応: BadRequestError → 400（http(s) 以外の URL と、内部向けの宛先）/
 * TooManyRequestsError → 429（1 人のユーザーが 60 秒に 30 回を超えた）。取得の失敗は usecase が空のメタデータに畳むので、
 * それ以外は 200 を返す。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /link-preview?url=
 *   H->>U: readLinkPreview（userId = c.var.user.id）
 *   alt 取得完了（成功、または失敗して空のメタデータ）
 *     U-->>H: LinkPreview
 *     H-->>C: 200 LinkPreview
 *   else 不正な URL / 内部向けの宛先
 *     U-->>H: BadRequestError
 *     H-->>C: 400 Bad Request
 *   else 取得が多すぎる
 *     U-->>H: TooManyRequestsError
 *     H-->>C: 429 Too Many Requests
 *   end
 *   Note over H: 成功時は LinkPreviewSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getLinkPreviewRouteHandler: RouteHandler<typeof getLinkPreviewRoute, Env> = (c) => {
  const data = c.req.valid('query')
  return Effect.runPromise(
    Effect.matchEffect(
      LinkPreviewUseCase.readLinkPreview({ url: data.url, userId: c.var.user.id }),
      {
        onSuccess: (value) => Effect.succeed(c.json(LinkPreviewSchema.parse(value), 200)),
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
            Match.exhaustive,
          ),
      },
    ),
  )
}
