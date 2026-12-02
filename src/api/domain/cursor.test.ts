import { describe, expect, test } from 'vite-plus/test'

import { makeNextCursor, parseCursor } from './cursor'

describe('makeNextCursor', () => {
  test('1 ページ分ちょうど取れたときだけ、最後の行からカーソルを作る', () => {
    const rows = [
      { sortAt: '2026-07-18T04:12:45.318+00:00', id: 'o5mllghwasufs0qts96hbv6m' },
      { sortAt: '2026-07-18T03:58:02.741+00:00', id: 'xkdh6ehxl3iy3j0d0ta62vgi' },
    ]
    expect(makeNextCursor({ rows, limit: 2 })).toBe(
      '2026-07-18T03:58:02.741+00:00_xkdh6ehxl3iy3j0d0ta62vgi',
    )
    expect(parseCursor({ cursor: String(makeNextCursor({ rows, limit: 2 })) })).toStrictEqual(
      rows[1],
    )
  })

  test('1 ページに満たないとき（もう次がない）に null を返す', () => {
    expect(
      makeNextCursor({
        rows: [{ sortAt: '2026-07-18T04:12:45.318+00:00', id: 'o5mllghwasufs0qts96hbv6m' }],
        limit: 20,
      }),
    ).toBeNull()
    expect(makeNextCursor({ rows: [], limit: 20 })).toBeNull()
  })

  test('件数 0 のページで 1 行も取れていないときに null を返す', () => {
    expect(makeNextCursor({ rows: [], limit: 0 })).toBeNull()
  })
})

describe('parseCursor', () => {
  test('最後の _ で日時と ID に分ける', () => {
    expect(
      parseCursor({ cursor: '2026-07-18T03:58:02.741+00:00_xkdh6ehxl3iy3j0d0ta62vgi' }),
    ).toStrictEqual({ sortAt: '2026-07-18T03:58:02.741+00:00', id: 'xkdh6ehxl3iy3j0d0ta62vgi' })
  })
})
