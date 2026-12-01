import * as z from 'zod'

const MakeMediaKeyInput = z
  .object({
    prefix: z
      .enum(['posts', 'avatars', 'covers'])
      .meta({ description: '保存先の prefix（posts / avatars / covers）。', example: 'posts' }),
    id: z
      .string()
      .meta({ description: 'メディアキーに使う一意な ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'メディアキーを組み立てる入力',
    example: { prefix: 'posts', id: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * メディアの保存キーを `<prefix>/<id>` の形で組み立てる。D1 にも R2 にも触れない純粋関数。
 *
 * id の発行（`createId()`）は副作用なので usecase で行い、ここではキーの形だけを決める。
 * ファイル名などのユーザー入力をキーに含めないので、パストラバーサルやキーの衝突（上書き）が起きない。
 *
 * @param input.prefix - 保存先の prefix（posts: 投稿画像 / avatars: アバター / covers: カバー画像）
 * @param input.id - usecase で発行した一意な ID（cuid2）
 * @returns R2 の保存キー（`<prefix>/<id>`）
 *
 * @example
 * ```ts
 * makeMediaKey({ prefix: 'avatars', id: 'tz4a98xxat96iws9zmbrgj3a' })
 * // => 'avatars/tz4a98xxat96iws9zmbrgj3a'
 * ```
 */
export function makeMediaKey(input: z.infer<typeof MakeMediaKeyInput>) {
  return `${input.prefix}/${input.id}`
}

const MakeMediaUrlInput = z
  .object({
    key: z.string().nullable().meta({
      description: 'バケット内のオブジェクトキー。',
      example: 'posts/po9a2b3c4d5e6f7g8h9i0j1k',
    }),
  })
  .readonly()
  .meta({
    description: 'メディア URL を組み立てる入力',
    example: { key: 'posts/po9a2b3c4d5e6f7g8h9i0j1k' },
  })

/**
 * メディアキーを、画像配信 API（`GET /api/media/{prefix}/{filename}`）の URL パスに変換する。D1 にも R2 にも触れない純粋関数。
 *
 * @param input.key - R2 のオブジェクトキー（未設定なら null）
 * @returns `/api/media/<key>`。key が null なら null
 *
 * @example
 * ```ts
 * makeMediaUrl({ key: 'posts/po9a2b3c4d5e6f7g8h9i0j1k' })
 * // => '/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k'
 * makeMediaUrl({ key: null })
 * // => null
 * ```
 */
export function makeMediaUrl(input: z.infer<typeof MakeMediaUrlInput>) {
  const { key } = input
  return key === null ? null : `/api/media/${key}`
}
