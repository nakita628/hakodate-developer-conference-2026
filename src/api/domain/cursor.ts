import * as z from 'zod'

const ParseCursorInput = z
  .object({
    cursor: z.string().meta({
      description: 'クライアントから受け取ったカーソル（makeNextCursor で作った文字列）。',
      example: '2026-01-15T09:30:00.000+00:00_k9x2m4p7q1r8s3t6u0v5w2y8',
    }),
  })
  .readonly()
  .meta({
    description: 'カーソルを読み直す入力',
    example: { cursor: '2026-01-15T09:30:00.000+00:00_k9x2m4p7q1r8s3t6u0v5w2y8' },
  })

/**
 * makeNextCursor で作ったカーソルを、最後の `_` で分けて `{ sortAt, id }` に戻す。D1 には触れない純粋関数。
 * カーソルの形（日時_ID）は、入口の検証（契約の @pattern）で確かめ済みのものだけが届く。
 *
 * @param input.cursor - クライアントから受け取ったカーソル（形は確かめ済み）
 * @returns `{ sortAt, id }`
 * @example
 * ```ts
 * parseCursor({ cursor: '2026-01-15T09:30:00.000+00:00_k9x2m4p7q1r8s3t6u0v5w2y8' })
 * // => { sortAt: '2026-01-15T09:30:00.000+00:00', id: 'k9x2m4p7q1r8s3t6u0v5w2y8' }
 * ```
 */
export function parseCursor(input: z.infer<typeof ParseCursorInput>) {
  const { cursor } = input
  const index = cursor.lastIndexOf('_')
  return { sortAt: cursor.slice(0, index), id: cursor.slice(index + 1) } as const
}

const MakeNextCursorInput = z
  .object({
    rows: z
      .array(
        z
          .object({
            sortAt: z.string().meta({
              description: '並び順の基準になる日時（DB に保存されている文字列のまま）。',
              example: '2026-01-15T09:30:00.000+00:00',
            }),
            id: z.string().meta({ description: '行の ID。', example: 'k9x2m4p7q1r8s3t6u0v5w2y8' }),
          })
          .readonly(),
      )
      .readonly()
      .meta({ description: 'このページで取れた行（並び順のまま）。' }),
    limit: z.number().meta({ description: '1 ページの件数。', example: 20 }),
  })
  .readonly()
  .meta({
    description: '次のページのカーソルを作る入力',
    example: {
      rows: [{ sortAt: '2026-01-15T09:30:00.000+00:00', id: 'k9x2m4p7q1r8s3t6u0v5w2y8' }],
      limit: 20,
    },
  })

/**
 * 次のページのカーソルを作る。D1 には触れない純粋関数。
 * 1 ページ分ちょうど取れたときだけ、最後の行の (sortAt, id) を `_` でつないでカーソルにする
 * （ISO 8601 の日時にも cuid2 の ID にも `_` は含まれない）。それより少なければ、もう次はないので null。
 * 次のページは、カーソルより古い行から返す。
 *
 * @param input.rows - このページで取れた行（並び順のまま）
 * @param input.limit - 1 ページの件数
 * @returns 次のページのカーソル。もう次がなければ null
 * @example
 * ```ts
 * makeNextCursor({ rows: [{ sortAt: '2026-01-15T09:30:00.000+00:00', id: 'k9x2' }], limit: 1 })
 * // => '2026-01-15T09:30:00.000+00:00_k9x2'
 * makeNextCursor({ rows: [], limit: 20 }) // => null
 * ```
 */
export function makeNextCursor(input: z.infer<typeof MakeNextCursorInput>) {
  const { rows, limit } = input
  const last = rows.at(-1)
  return rows.length === limit && last !== undefined ? `${last.sortAt}_${last.id}` : null
}
