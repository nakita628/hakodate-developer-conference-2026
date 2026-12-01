import { expect, test } from 'vite-plus/test'

import { isPostAuthor, makePosts } from './post'

/**
 * domain/post の単体テスト。D1 に触れない純粋関数なので、入力のオブジェクトを手で組み立てて確かめる。
 */

test('isPostAuthor', () => {
  expect(
    isPostAuthor({ authorId: 'ju1wi8dvel6dksl1zfvjy8ve', userId: 'ju1wi8dvel6dksl1zfvjy8ve' }),
  ).toBe(true)
  expect(
    isPostAuthor({ authorId: 'ju1wi8dvel6dksl1zfvjy8ve', userId: 'xgse0sntpq34tdmc1qlu18dn' }),
  ).toBe(false)
})

test('makePosts', () => {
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

  const result = makePosts({ posts, postParts: { authors, repostCounts: [], repostedPostIds: [] } })

  expect(result.map((post) => post.author.username)).toStrictEqual(['alice'])
})
