import { describe, expect, test } from 'vite-plus/test'

import { makeMediaKey, makeMediaUrl } from './media'

/**
 * domain/media の単体テスト。domain は D1 にも R2 にも触れない純粋関数なので、入力と結果だけで確かめられる。
 */

describe('makeMediaKey', () => {
  test('接頭辞と ID を / でつなぐ', () => {
    expect(makeMediaKey({ prefix: 'avatars', id: 'tz4a98xxat96iws9zmbrgj3a' })).toBe(
      'avatars/tz4a98xxat96iws9zmbrgj3a',
    )
  })
})

describe('makeMediaUrl', () => {
  test('キーを配信用の URL にし、キーが null なら null を返す', () => {
    expect(makeMediaUrl({ key: 'posts/po9a2b3c4d5e6f7g8h9i0j1k' })).toBe(
      '/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k',
    )
    expect(makeMediaUrl({ key: null })).toBeNull()
  })
})
