import { env } from 'cloudflare:workers'
import { Effect } from 'effect'
import * as z from 'zod'

import { StorageError } from '@/api/errors'

const ReadBucketInput = z
  .object({
    key: z.string().meta({
      description: 'バケット内のオブジェクトキー。',
      example: 'posts/po9a2b3c4d5e6f7g8h9i0j1k',
    }),
  })
  .readonly()
  .meta({
    description: 'R2 からオブジェクトを読み込む入力',
    example: { key: 'posts/po9a2b3c4d5e6f7g8h9i0j1k' },
  })

/**
 * R2（バインディング `MEDIA`）からオブジェクトを 1 つ読む。D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * R2 SDK の型をそのまま返す。本文は呼び出し側が `.body` や `.arrayBuffer()` で読む。
 *
 * ```mermaid
 * flowchart LR
 *   K[key] --> G[MEDIA.get] --> Q{キーがある?}
 *   Q -->|ある| B[R2ObjectBody]
 *   Q -->|ない| N[null]
 *   G -.->|失敗| E[StorageError]
 * ```
 *
 * @param input.key - 読むオブジェクトのキー（例: `posts/<id>`）
 * @returns R2ObjectBody を返す Effect。キーがなければ null
 * @throws StorageError R2 の get が失敗したとき（唯一の呼び出し元 readImage は null に畳み、handler が 404 にする）
 */
export function readBucket(input: z.infer<typeof ReadBucketInput>) {
  const { key } = input
  return Effect.tryPromise({
    try: () => env.MEDIA.get(key),
    catch: (cause) => new StorageError({ cause }),
  })
}

const UpdateBucketInput = z
  .object({
    key: z.string().meta({
      description: 'バケット内のオブジェクトキー。',
      example: 'posts/po9a2b3c4d5e6f7g8h9i0j1k',
    }),
    value: z
      .custom<ArrayBuffer | ArrayBufferView | Blob | string>()
      .meta({ description: '書き込む値。' }),
    options: z.custom<R2PutOptions>().meta({
      description: 'R2 の put オプション（オブジェクトと一緒に保存する Content-Type など）。',
      example: { httpMetadata: { contentType: 'image/png' } },
    }),
  })
  .readonly()
  .meta({
    description: 'R2 にオブジェクトを書き込む入力',
    example: { key: 'posts/po9a2b3c4d5e6f7g8h9i0j1k' },
  })

/**
 * R2（バインディング `MEDIA`）にオブジェクトを書く。同じキーがあれば上書きする。
 * D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * ```mermaid
 * flowchart LR
 *   I[key / value / options] --> P[MEDIA.put<br/>同じキーは上書き] --> O[R2Object]
 *   P -.->|失敗| E[StorageError]
 * ```
 *
 * @param input.key - 保存先のキー（makeMediaKey で組み立てた `<prefix>/<id>`）
 * @param input.value - 保存する本文（ArrayBuffer / ArrayBufferView / Blob / string）
 * @param input.options - R2 の put オプション（`httpMetadata.contentType` で Content-Type を一緒に保存する）
 * @returns 保存したオブジェクトのメタデータ（R2Object）を返す Effect
 * @throws StorageError R2 の put が失敗したとき（→ 503）
 */
export function updateBucket(input: z.infer<typeof UpdateBucketInput>) {
  const { key, value, options } = input
  return Effect.tryPromise({
    try: () => env.MEDIA.put(key, value, options),
    catch: (cause) => new StorageError({ cause }),
  })
}

const DeleteBucketInput = z
  .object({
    key: z.string().meta({
      description: 'バケット内のオブジェクトキー。',
      example: 'posts/po9a2b3c4d5e6f7g8h9i0j1k',
    }),
  })
  .readonly()
  .meta({
    description: 'R2 のオブジェクトを削除する入力',
    example: { key: 'posts/po9a2b3c4d5e6f7g8h9i0j1k' },
  })

/**
 * R2（バインディング `MEDIA`）からオブジェクトを削除する。D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * 存在しないキーを消してもエラーにならない。呼び出し側（投稿・アカウントの削除、補償、古い画像の掃除）は
 * ベストエフォートとして StorageError を握りつぶしている。
 *
 * ```mermaid
 * flowchart LR
 *   K[key] --> D[MEDIA.delete<br/>キーがなくても成功] --> V[void]
 *   D -.->|失敗| E[StorageError]
 * ```
 *
 * @param input.key - 削除するオブジェクトのキー
 * @returns void を返す Effect
 * @throws StorageError R2 の delete が失敗したとき（呼び出し側がすべて握りつぶすので、HTTP のエラーにはならない）
 */
export function deleteBucket(input: z.infer<typeof DeleteBucketInput>) {
  const { key } = input
  return Effect.tryPromise({
    try: () => env.MEDIA.delete(key),
    catch: (cause) => new StorageError({ cause }),
  })
}
