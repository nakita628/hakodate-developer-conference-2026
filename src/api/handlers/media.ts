import type { RouteHandler } from '@hono/zod-openapi'
import { Effect } from 'effect'

import type { Env } from '@/api/lib'
import type { getMediaPrefixFilenameRoute } from '@/api/routes'
import * as ImageUseCase from '@/api/usecases'

/**
 * `GET /media/{prefix}/{filename}` ハンドラ。R2 から画像を読み込み、本文をそのまま返す。
 *
 * 認証なしで通るパス（キーが推測できない URL で配信する）。キーは作り直さないので、
 * 1 年の immutable キャッシュを付ける。
 * 見つからないときも R2 の障害のときも、usecase が null に畳むので本文なしの 404 を返す
 * （`<img>` に problem document を渡しても意味がないため）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /media/{prefix}/{filename}
 *   H->>U: readImage（key = prefix/filename）
 *   alt オブジェクトが見つかった
 *     U-->>H: object
 *     Note over H: Content-Type（なければ application/octet-stream）/<br/>Cache-Control: public, max-age=31536000, immutable / ETag / X-Content-Type-Options: nosniff
 *     H-->>C: 200 画像の本文
 *   else 存在しない、またはストレージ障害（usecase が null に畳む）
 *     U-->>H: null
 *     H-->>C: 404（本文なし）
 *   end
 * ```
 */
export const getMediaPrefixFilenameRouteHandler: RouteHandler<
  typeof getMediaPrefixFilenameRoute,
  Env
> = async (c) => {
  const data = c.req.valid('param')
  const object = await Effect.runPromise(
    ImageUseCase.readImage({ key: `${data.prefix}/${data.filename}` }),
  )
  if (object === null) {
    return c.body(null, 404)
  }
  c.header('Content-Type', object.httpMetadata?.contentType ?? 'application/octet-stream')
  c.header('Cache-Control', 'public, max-age=31536000, immutable')
  c.header('ETag', object.httpEtag)
  c.header('X-Content-Type-Options', 'nosniff')
  return c.body(object.body)
}
