import { describe, expect, test } from 'vite-plus/test'

import { isPostAuthor, makePosts, parseMentions } from './post'

/**
 * domain/post の単体テスト。D1 に触れない純粋関数なので、入力のオブジェクトを手で組み立てて確かめる。
 */

describe('isPostAuthor', () => {
  test('ポストの作者の ID と同じときだけ true を返す', () => {
    expect(
      isPostAuthor({ authorId: 'ju1wi8dvel6dksl1zfvjy8ve', userId: 'ju1wi8dvel6dksl1zfvjy8ve' }),
    ).toBe(true)
    expect(
      isPostAuthor({ authorId: 'ju1wi8dvel6dksl1zfvjy8ve', userId: 'xgse0sntpq34tdmc1qlu18dn' }),
    ).toBe(false)
  })
})

describe('makePosts', () => {
  test('作者が見つかったポストだけを返し、メンションされたユーザーを付ける', () => {
    const base = {
      text: 'hello',
      img: null,
      repostedById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    const posts = [
      { ...base, id: 'mrgltx0drl7mki2souqqxjr5', authorId: 'ju1wi8dvel6dksl1zfvjy8ve' },
      { ...base, id: 'hevzjwbb3op5cac7lcobpmyv', authorId: 'xgse0sntpq34tdmc1qlu18dn' },
    ]
    const authors = [
      { id: 'ju1wi8dvel6dksl1zfvjy8ve', username: 'alice', fullName: 'Alice', profileImg: null },
    ]

    const mentions = [
      {
        postId: 'mrgltx0drl7mki2souqqxjr5',
        id: 'xgse0sntpq34tdmc1qlu18dn',
        username: 'bob',
        fullName: 'Bob',
        profileImg: 'avatars/xgse0sntpq34tdmc1qlu18dn',
      },
    ]

    const result = makePosts({
      posts,
      postParts: { authors, repostCounts: [], repostedPostIds: [], mentions },
    })

    expect(result.map((post) => post.author.username)).toStrictEqual(['alice'])
    expect(result.at(0)?.mentions).toStrictEqual([
      {
        id: 'xgse0sntpq34tdmc1qlu18dn',
        username: 'bob',
        fullName: 'Bob',
        profileImg: '/api/media/avatars/xgse0sntpq34tdmc1qlu18dn',
      },
    ])
  })
})

describe('parseMentions', () => {
  test('@ユーザー名を小文字で重複なく取り出す（メールや URL の中・16 文字以上は除き、10 件まで）', () => {
    expect(parseMentions({ text: '@alice @Bob こんにちは！ @ALICE' })).toStrictEqual([
      'alice',
      'bob',
    ])
    expect(parseMentions({ text: 'こんにちは@alice、@bob_1.' })).toStrictEqual(['alice', 'bob_1'])
    expect(
      parseMentions({ text: 'mail@example.com https://example.com/@alice @@bob' }),
    ).toStrictEqual([])
    expect(parseMentions({ text: '@abcdefghijklmnop @abcdefghijklmno' })).toStrictEqual([
      'abcdefghijklmno',
    ])
    expect(
      parseMentions({ text: Array.from({ length: 12 }, (_, index) => `@user${index}`).join(' ') }),
    ).toHaveLength(10)
  })
})
