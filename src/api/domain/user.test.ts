import { describe, expect, test } from 'vite-plus/test'

import { isSameUser, makeAuthUser, makeUserProfile, makeUserSummary } from './user'

describe('makeUserSummary', () => {
  test('アバターのキーを配信用の URL にする', () => {
    expect(
      makeUserSummary({
        id: 'gi534l3re1umhd2j2baj1bx3',
        username: 'sato_haruka',
        fullName: '佐藤 遥',
        profileImg: 'avatars/pzyrz2f44h8q6ygpqna3m5vr',
      }),
    ).toStrictEqual({
      id: 'gi534l3re1umhd2j2baj1bx3',
      username: 'sato_haruka',
      fullName: '佐藤 遥',
      profileImg: '/api/media/avatars/pzyrz2f44h8q6ygpqna3m5vr',
    })
  })

  test('アバターが未設定なら profileImg を null にする', () => {
    expect(
      makeUserSummary({
        id: 's72htmrv66szyq22gm17f10z',
        username: 'k_takahashi7',
        fullName: '高橋 健太',
        profileImg: null,
      }),
    ).toStrictEqual({
      id: 's72htmrv66szyq22gm17f10z',
      username: 'k_takahashi7',
      fullName: '高橋 健太',
      profileImg: null,
    })
  })
})

describe('makeAuthUser', () => {
  test('ログイン中のユーザーを、アバターとカバーを配信用の URL にして返す', () => {
    expect(
      makeAuthUser({
        id: 'gi534l3re1umhd2j2baj1bx3',
        username: 'sato_haruka',
        fullName: '佐藤 遥',
        email: 'haruka.sato@gmail.com',
        profileImg: 'avatars/pzyrz2f44h8q6ygpqna3m5vr',
        coverImg: 'covers/owonb02eo7ajs9m419zgnjll',
        bio: '函館在住のフロントエンドエンジニア。Hono と TypeScript が好きです。',
        link: 'https://github.com/sato-haruka',
      }),
    ).toStrictEqual({
      id: 'gi534l3re1umhd2j2baj1bx3',
      username: 'sato_haruka',
      fullName: '佐藤 遥',
      email: 'haruka.sato@gmail.com',
      profileImg: '/api/media/avatars/pzyrz2f44h8q6ygpqna3m5vr',
      coverImg: '/api/media/covers/owonb02eo7ajs9m419zgnjll',
      bio: '函館在住のフロントエンドエンジニア。Hono と TypeScript が好きです。',
      link: 'https://github.com/sato-haruka',
    })
  })

  test('登録したばかりで画像もプロフィールもないユーザーをそのまま返す', () => {
    expect(
      makeAuthUser({
        id: 's72htmrv66szyq22gm17f10z',
        username: 'k_takahashi7',
        fullName: '高橋 健太',
        email: 'k.takahashi@icloud.com',
        profileImg: null,
        coverImg: null,
        bio: '',
        link: '',
      }),
    ).toStrictEqual({
      id: 's72htmrv66szyq22gm17f10z',
      username: 'k_takahashi7',
      fullName: '高橋 健太',
      email: 'k.takahashi@icloud.com',
      profileImg: null,
      coverImg: null,
      bio: '',
      link: '',
    })
  })
})

describe('makeUserProfile', () => {
  test('users の行にフォローの人数と、閲覧者がフォローしているかを付ける', () => {
    const createdAt = new Date('2026-03-02T11:24:08.913Z')
    expect(
      makeUserProfile({
        user: {
          id: 'gi534l3re1umhd2j2baj1bx3',
          username: 'sato_haruka',
          fullName: '佐藤 遥',
          profileImg: 'avatars/pzyrz2f44h8q6ygpqna3m5vr',
          coverImg: null,
          bio: '函館在住のフロントエンドエンジニア。Hono と TypeScript が好きです。',
          link: 'https://github.com/sato-haruka',
          createdAt,
        },
        followersCount: 128,
        followingCount: 87,
        isFollowing: true,
      }),
    ).toStrictEqual({
      id: 'gi534l3re1umhd2j2baj1bx3',
      username: 'sato_haruka',
      fullName: '佐藤 遥',
      profileImg: '/api/media/avatars/pzyrz2f44h8q6ygpqna3m5vr',
      coverImg: null,
      bio: '函館在住のフロントエンドエンジニア。Hono と TypeScript が好きです。',
      link: 'https://github.com/sato-haruka',
      followersCount: 128,
      followingCount: 87,
      isFollowing: true,
      createdAt,
    })
  })
})

describe('isSameUser', () => {
  test('ID が同じときだけ true を返す', () => {
    expect(
      isSameUser({ userId: 'gi534l3re1umhd2j2baj1bx3', targetId: 'gi534l3re1umhd2j2baj1bx3' }),
    ).toBe(true)
    expect(
      isSameUser({ userId: 'gi534l3re1umhd2j2baj1bx3', targetId: 's72htmrv66szyq22gm17f10z' }),
    ).toBe(false)
  })
})
