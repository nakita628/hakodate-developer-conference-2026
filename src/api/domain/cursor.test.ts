import { describe, expect, test } from 'vite-plus/test'

import { makeNextCursor, parseCursor } from './cursor'

/**
 * ページ送りのカーソル（domain/cursor）の単体テスト。カーソルは「最後の行の日時と ID」を `_` で
 * つないだ文字列で、クライアントから戻ってきたものを parseCursor で読み直して SQL の条件に使う。
 */

describe('makeNextCursor', () => {
  test('1 ページ分ちょうど取れたときだけ、最後の行からカーソルを作る', () => {
    const rows = [
      { sortAt: '2026-01-15T09:30:00.000+00:00', id: 'a1' },
      { sortAt: '2026-01-15T09:29:00.000+00:00', id: 'b2' },
    ]
    expect(makeNextCursor({ rows, limit: 2 })).toBe('2026-01-15T09:29:00.000+00:00_b2')
    expect(parseCursor({ cursor: String(makeNextCursor({ rows, limit: 2 })) })).toStrictEqual(
      rows[1],
    )
  })

  test('1 ページに満たないとき（もう次がない）に null を返す', () => {
    expect(
      makeNextCursor({ rows: [{ sortAt: '2026-01-15T09:30:00.000+00:00', id: 'a1' }], limit: 2 }),
    ).toBeNull()
    expect(makeNextCursor({ rows: [], limit: 20 })).toBeNull()
  })
})
