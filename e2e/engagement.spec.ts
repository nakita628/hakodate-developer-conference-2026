import { expect, test } from '@playwright/test'

import { createPostViaApi, newLoggedInUser } from './helpers'

/**
 * いいね・コメント・ブックマークの E2E。
 *
 * 投稿する人と反応する人の 2 人が要るので、ブラウザのコンテキスト（Cookie の入れ物）を 2 つ作り、
 * それぞれ別のユーザーとしてログインした状態にする（social.spec.ts と同じ準備のしかた）。
 * 投稿の本文に実行ごとの文字列を入れて、全体のタイムラインに並ぶほかのテストの投稿と見分ける。
 */
/** `GET /api/posts/{postId}/comments` のレスポンスから、先頭のコメントの ID を取り出す（なければ空文字） */
function readFirstCommentId(page: unknown) {
  if (typeof page !== 'object' || page === null || !('items' in page)) return ''
  const items: unknown = page.items
  const first: unknown = Array.isArray(items) ? items.at(0) : undefined
  return typeof first === 'object' &&
    first !== null &&
    'id' in first &&
    typeof first.id === 'string'
    ? first.id
    : ''
}

test.describe('いいね・コメント・ブックマーク', () => {
  // 守るもの: いいねの楽観的更新と件数、投稿者への通知、通知の一意制約
  // （いいね → 取り消し → いいねを繰り返しても通知は 1 件）、自分の投稿へのいいねは通知しないこと。
  test('いいねすると件数が増え、投稿者に通知が 1 件だけ届く', async ({ browser }) => {
    const author = await newLoggedInUser(browser, 'Author')
    const fan = await newLoggedInUser(browser, 'Fan')
    const text = `いいねされる投稿 ${Date.now().toString(36)}`
    const postId = await createPostViaApi(author.context.request, text)

    await fan.page.goto('/')
    const article = fan.page.getByRole('article').filter({ hasText: text })
    await article.getByRole('button', { name: 'いいね（0件）' }).click()
    const liked = article.getByRole('button', { name: 'いいね（1件）' })
    await expect(liked).toHaveAttribute('aria-pressed', 'true')

    // 取り消してもう一度いいねしても、通知は増えない
    const unlike = await fan.context.request.delete(`/api/posts/${postId}/like`)
    expect(unlike.status(), await unlike.text()).toBe(200)
    expect(await unlike.json()).toMatchObject({ likeCount: 0, liked: false })
    const relike = await fan.context.request.put(`/api/posts/${postId}/like`)
    expect(relike.status(), await relike.text()).toBe(200)
    expect(await relike.json()).toMatchObject({ likeCount: 1, liked: true })
    // 自分の投稿へのいいねは通知しない
    const selfLike = await author.context.request.put(`/api/posts/${postId}/like`)
    expect(await selfLike.json()).toMatchObject({ likeCount: 2, liked: true })

    await author.page.goto('/notifications')
    await expect(author.page.getByText('さんがポストにいいねしました')).toHaveCount(1)
    await expect(author.page.getByText(`@${fan.user.username}`, { exact: true })).toBeVisible()
    await expect(author.page.getByText(text, { exact: true })).toBeVisible()

    for (const { context } of [author, fan]) {
      await context.close()
    }
  })

  // 守るもの: コメント欄の開閉、コメントの作成と一覧、コメント数の更新、投稿者への通知、
  // 本人だけが消せること（他人は 403、別の投稿の ID を混ぜると 404）。
  test('コメントすると一覧と件数に出て、投稿者に通知が届き、本人だけが消せる', async ({
    browser,
  }) => {
    const author = await newLoggedInUser(browser, 'Author')
    const commenter = await newLoggedInUser(browser, 'Commenter')
    const run = Date.now().toString(36)
    const text = `コメントされる投稿 ${run}`
    const postId = await createPostViaApi(author.context.request, text)
    const otherPostId = await createPostViaApi(author.context.request, `別の投稿 ${run}`)
    const commentText = `おつかれさまでした ${run}`

    await commenter.page.goto('/')
    const article = commenter.page.getByRole('article').filter({ hasText: text })
    await article.getByRole('button', { name: 'コメント（0件）' }).click()
    await expect(article.getByText('まだコメントはありません')).toBeVisible()
    await article.getByLabel('コメントの本文').fill(`  ${commentText}  `)
    await article.getByRole('button', { name: 'コメントする' }).click()
    await expect(article.getByText(commentText, { exact: true })).toBeVisible()
    await expect(article.getByRole('button', { name: 'コメント（1件）' })).toBeVisible()
    await expect(article.getByLabel('コメントの本文')).toHaveValue('')

    const list = await commenter.context.request.get(`/api/posts/${postId}/comments`)
    expect(list.status(), await list.text()).toBe(200)
    const page: unknown = await list.json()
    expect(page).toMatchObject({ items: [{ text: commentText }], nextCursor: null })
    const commentId = readFirstCommentId(page)
    expect(commentId).not.toBe('')

    // 投稿者でも、他人のコメントは消せない。別の投稿の ID と組み合わせると 404
    const forbidden = await author.context.request.delete(
      `/api/posts/${postId}/comments/${commentId}`,
    )
    expect(forbidden.status(), await forbidden.text()).toBe(403)
    const mismatched = await commenter.context.request.delete(
      `/api/posts/${otherPostId}/comments/${commentId}`,
    )
    expect(mismatched.status(), await mismatched.text()).toBe(404)
    // 空白だけのコメントは入口で 422
    const blank = await commenter.context.request.post(`/api/posts/${postId}/comments`, {
      data: { text: '   ' },
    })
    expect(blank.status(), await blank.text()).toBe(422)

    await author.page.goto('/notifications')
    await expect(author.page.getByText('さんがポストにコメントしました')).toHaveCount(1)
    await expect(
      author.page.getByText(`@${commenter.user.username}`, { exact: true }),
    ).toBeVisible()

    await article.getByRole('button', { name: 'コメントを削除' }).click()
    await expect(article.getByText(commentText, { exact: true })).toBeHidden()
    await expect(article.getByRole('button', { name: 'コメント（0件）' })).toBeVisible()

    for (const { context } of [author, commenter]) {
      await context.close()
    }
  })

  // 守るもの: ブックマークの楽観的更新、ブックマーク画面（feed=bookmarks）に出ること、
  // ブックマークは本人にしか見えないこと、外すと一覧から消えること。
  test('ブックマークした投稿がブックマーク画面に出て、外すと消える。ほかの人には見えない', async ({
    browser,
  }) => {
    const author = await newLoggedInUser(browser, 'Author')
    const reader = await newLoggedInUser(browser, 'Reader')
    const text = `あとで読む投稿 ${Date.now().toString(36)}`
    await createPostViaApi(author.context.request, text)

    await reader.page.goto('/')
    const article = reader.page.getByRole('article').filter({ hasText: text })
    await article.getByRole('button', { name: 'ブックマーク' }).click()
    await expect(article.getByRole('button', { name: 'ブックマーク' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await reader.page.getByRole('link', { name: 'ブックマーク' }).click()
    await expect(reader.page).toHaveURL(/\/bookmarks$/u)
    const bookmarked = reader.page.getByRole('article').filter({ hasText: text })
    await expect(bookmarked).toBeVisible()

    // 投稿者のブックマーク画面には出ない
    await author.page.goto('/bookmarks')
    await expect(author.page.getByText('まだポストがありません 👻')).toBeVisible()

    await bookmarked.getByRole('button', { name: 'ブックマーク' }).click()
    await expect(bookmarked).toBeHidden()
    await expect(reader.page.getByText('まだポストがありません 👻')).toBeVisible()

    for (const { context } of [author, reader]) {
      await context.close()
    }
  })
})
