import { Effect, Result } from 'effect'
import * as z from 'zod'

import * as BucketService from '@/api/services'

const ReadImageInput = z
  .object({
    key: z.string().meta({
      description: 'バケット内のオブジェクトキー。',
      example: 'posts/po9a2b3c4d5e6f7g8h9i0j1k',
    }),
  })
  .readonly()
  .meta({
    description: '画像を読み込む入力',
    example: { key: 'posts/po9a2b3c4d5e6f7g8h9i0j1k' },
  })

/**
 * R2 から画像を 1 件読み込む。見つからないときも、R2 の障害（StorageError）のときも null を返す。
 *
 * どちらも「画像がない」として扱い、null を 404 にするのは handler の役目。
 * 失敗チャネルは空なので、呼び出し側でエラー処理はいらない。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readImage
 *   participant S as BucketService (R2)
 *   U->>S: readBucket
 *   alt オブジェクトが見つかった
 *     S-->>U: object
 *   else 存在しない
 *     S-->>U: null
 *   else ストレージ障害
 *     S-->>U: StorageError
 *     Note over U: ログに残して null に畳む（画像は 404 になる）
 *   end
 * ```
 *
 * @param input.key - R2 のオブジェクトキー。`<prefix>/<filename>` の形。例: `posts/po9a2b3c4d5e6f7g8h9i0j1k`
 * @returns R2 のオブジェクト（本文と httpMetadata / httpEtag）。見つからない・読めないときは null
 */
export function readImage(input: z.infer<typeof ReadImageInput>) {
  return Effect.gen(function* () {
    const object = yield* Effect.result(BucketService.readBucket({ key: input.key }))
    if (Result.isFailure(object)) {
      yield* Effect.logError('r2 read failed', object.failure.cause)
      return null
    }
    return object.success
  })
}
