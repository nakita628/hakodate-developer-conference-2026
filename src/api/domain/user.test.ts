import { describe, expect, test } from 'vite-plus/test'

import { isSameUser } from './user'

/**
 * domain/user の単体テスト。domain は D1 に触れない純粋関数なので、データベースもサーバーも
 * 起動せずに、入力と結果だけで確かめられる。
 */

describe('isSameUser', () => {
  test('ID が同じときだけ true を返す', () => {
    expect(
      isSameUser({ userId: 'ju1wi8dvel6dksl1zfvjy8ve', targetId: 'ju1wi8dvel6dksl1zfvjy8ve' }),
    ).toBe(true)
    expect(
      isSameUser({ userId: 'ju1wi8dvel6dksl1zfvjy8ve', targetId: 'xgse0sntpq34tdmc1qlu18dn' }),
    ).toBe(false)
  })
})
