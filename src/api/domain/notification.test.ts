import { describe, expect, test } from 'vite-plus/test'

import { makeNotification } from './notification'

/**
 * domain/notification の単体テスト。domain は D1 に触れない純粋関数なので、入力と結果だけで確かめられる。
 */

describe('makeNotification', () => {
  test('DB の行を通知の形にし、ポストがあるときだけ post を付ける', () => {
    const createdAt = new Date('2026-01-15T09:30:00.000Z')
    expect(
      makeNotification({
        id: 'n1a2b3c4d5e6f7g8h9i0j1k2',
        type: 'follow',
        read: false,
        createdAt,
        fromId: 'tz4a98xxat96iws9zmbrgj3a',
        fromUsername: 'alice',
        fromFullName: 'Alice',
        fromProfileImg: 'avatars/tz4a98xxat96iws9zmbrgj3a',
        postId: null,
        postText: null,
      }),
    ).toStrictEqual({
      id: 'n1a2b3c4d5e6f7g8h9i0j1k2',
      type: 'follow',
      read: false,
      from: {
        id: 'tz4a98xxat96iws9zmbrgj3a',
        username: 'alice',
        fullName: 'Alice',
        profileImg: '/api/media/avatars/tz4a98xxat96iws9zmbrgj3a',
      },
      createdAt,
    })
    expect(
      makeNotification({
        id: 'n1a2b3c4d5e6f7g8h9i0j1k2',
        type: 'mention',
        read: false,
        createdAt,
        fromId: 'tz4a98xxat96iws9zmbrgj3a',
        fromUsername: 'alice',
        fromFullName: 'Alice',
        fromProfileImg: null,
        postId: 'k9x2m4p7q1r8s3t6u0v5w2y8',
        postText: '@bob こんにちは！',
      }).post,
    ).toStrictEqual({ id: 'k9x2m4p7q1r8s3t6u0v5w2y8', text: '@bob こんにちは！' })
  })
})
