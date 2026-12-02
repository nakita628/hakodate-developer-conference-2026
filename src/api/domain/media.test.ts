import { describe, expect, test } from 'vite-plus/test'

import { makeMediaKey, makeMediaUrl } from './media'

describe('makeMediaKey', () => {
  test('接頭辞と ID を / でつなぐ', () => {
    expect(makeMediaKey({ prefix: 'avatars', id: 'pzyrz2f44h8q6ygpqna3m5vr' })).toBe(
      'avatars/pzyrz2f44h8q6ygpqna3m5vr',
    )
  })
})

describe('makeMediaUrl', () => {
  test('キーを配信用の URL にし、キーが null なら null を返す', () => {
    expect(makeMediaUrl({ key: 'posts/if3b0bgjiaexh2hbi7yb16ix' })).toBe(
      '/api/media/posts/if3b0bgjiaexh2hbi7yb16ix',
    )
    expect(makeMediaUrl({ key: null })).toBeNull()
  })
})
