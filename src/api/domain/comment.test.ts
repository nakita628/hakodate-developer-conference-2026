import { describe, expect, test } from 'vite-plus/test'

import { isCommentAuthor, makeComment } from './comment'

describe('makeComment', () => {
  test('書いた人の列を author にまとめ、アイコンを配信用の URL にする', () => {
    const createdAt = new Date('2026-07-18T10:02:44.318Z')
    expect(
      makeComment({
        id: 'ua0vb2kq6r9y3x1m8d4e7c5f',
        postId: 'is1dtapjytf21f5vavf2g7q0',
        text: '発表資料あとで見返します！',
        createdAt,
        authorId: 'gi534l3re1umhd2j2baj1bx3',
        authorUsername: 'sato_haruka',
        authorFullName: '佐藤 遥',
        authorProfileImg: 'avatars/pzyrz2f44h8q6ygpqna3m5vr',
      }),
    ).toStrictEqual({
      id: 'ua0vb2kq6r9y3x1m8d4e7c5f',
      postId: 'is1dtapjytf21f5vavf2g7q0',
      text: '発表資料あとで見返します！',
      author: {
        id: 'gi534l3re1umhd2j2baj1bx3',
        username: 'sato_haruka',
        fullName: '佐藤 遥',
        profileImg: '/api/media/avatars/pzyrz2f44h8q6ygpqna3m5vr',
      },
      createdAt,
    })
  })

  test('アイコンが未設定なら profileImg は null のまま', () => {
    const createdAt = new Date('2026-07-18T10:05:01.090Z')
    expect(
      makeComment({
        id: 'pq3cz8n1w5t0r7k2v9h4j6s1',
        postId: 'is1dtapjytf21f5vavf2g7q0',
        text: 'おつかれさまでした',
        createdAt,
        authorId: 's72htmrv66szyq22gm17f10z',
        authorUsername: 'k_takahashi7',
        authorFullName: '高橋 健太',
        authorProfileImg: null,
      }).author.profileImg,
    ).toBeNull()
  })
})

describe('isCommentAuthor', () => {
  test('コメントを書いた人の ID と同じときだけ true を返す', () => {
    expect(
      isCommentAuthor({ authorId: 'gi534l3re1umhd2j2baj1bx3', userId: 'gi534l3re1umhd2j2baj1bx3' }),
    ).toBe(true)
    expect(
      isCommentAuthor({ authorId: 'gi534l3re1umhd2j2baj1bx3', userId: 's72htmrv66szyq22gm17f10z' }),
    ).toBe(false)
  })
})
