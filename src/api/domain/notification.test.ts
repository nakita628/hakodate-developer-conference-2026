import { describe, expect, test } from 'vite-plus/test'

import { makeNotification } from './notification'

describe('makeNotification', () => {
  test('DB の行を通知の形にし、ポストがあるときだけ post を付ける', () => {
    const createdAt = new Date('2026-07-18T04:12:45.318Z')
    expect(
      makeNotification({
        id: 'karp05y1rodskx2d1idsvaim',
        type: 'follow',
        read: false,
        createdAt,
        fromId: 'gi534l3re1umhd2j2baj1bx3',
        fromUsername: 'sato_haruka',
        fromFullName: '佐藤 遥',
        fromProfileImg: 'avatars/pzyrz2f44h8q6ygpqna3m5vr',
        postId: null,
        postText: null,
      }),
    ).toStrictEqual({
      id: 'karp05y1rodskx2d1idsvaim',
      type: 'follow',
      read: false,
      from: {
        id: 'gi534l3re1umhd2j2baj1bx3',
        username: 'sato_haruka',
        fullName: '佐藤 遥',
        profileImg: '/api/media/avatars/pzyrz2f44h8q6ygpqna3m5vr',
      },
      createdAt,
    })
    expect(
      makeNotification({
        id: 'karp05y1rodskx2d1idsvaim',
        type: 'mention',
        read: true,
        createdAt,
        fromId: 'gi534l3re1umhd2j2baj1bx3',
        fromUsername: 'sato_haruka',
        fromFullName: '佐藤 遥',
        fromProfileImg: null,
        postId: 'is1dtapjytf21f5vavf2g7q0',
        postText: '@k_takahashi7 さっきの LT のスライド、あとで共有してもらえますか？',
      }).post,
    ).toStrictEqual({
      id: 'is1dtapjytf21f5vavf2g7q0',
      text: '@k_takahashi7 さっきの LT のスライド、あとで共有してもらえますか？',
    })
  })
  test('本文のないポスト（画像だけ）の通知で、post に text を付けない', () => {
    expect(
      makeNotification({
        id: 'olnlintk926ug15pwddwnz23',
        type: 'mention',
        read: false,
        createdAt: new Date('2026-07-18T03:02:19.660Z'),
        fromId: 's72htmrv66szyq22gm17f10z',
        fromUsername: 'k_takahashi7',
        fromFullName: '高橋 健太',
        fromProfileImg: null,
        postId: 'rtamr13puqsjj5f7q183mzed',
        postText: null,
      }),
    ).toStrictEqual({
      id: 'olnlintk926ug15pwddwnz23',
      type: 'mention',
      read: false,
      from: {
        id: 's72htmrv66szyq22gm17f10z',
        username: 'k_takahashi7',
        fullName: '高橋 健太',
        profileImg: null,
      },
      post: { id: 'rtamr13puqsjj5f7q183mzed' },
      createdAt: new Date('2026-07-18T03:02:19.660Z'),
    })
  })
  test('いいね・コメントの通知にも、もとになった自分のポストを post として付ける', () => {
    const base = {
      read: false,
      createdAt: new Date('2026-07-18T10:02:44.318Z'),
      fromId: 's72htmrv66szyq22gm17f10z',
      fromUsername: 'k_takahashi7',
      fromFullName: '高橋 健太',
      fromProfileImg: null,
      postId: 'is1dtapjytf21f5vavf2g7q0',
      postText: 'はじめての登壇、緊張したけど楽しかった！',
    } as const
    const post = {
      id: 'is1dtapjytf21f5vavf2g7q0',
      text: 'はじめての登壇、緊張したけど楽しかった！',
    } as const
    expect(
      makeNotification({ ...base, id: 'f8wq1zr5c0n3k7t2y6m9p4hd', type: 'like' }),
    ).toMatchObject({ type: 'like', post })
    expect(
      makeNotification({ ...base, id: 'b3ys7lq0v2m8x5r1n6c9k4tj', type: 'comment' }),
    ).toMatchObject({ type: 'comment', post })
  })
})
