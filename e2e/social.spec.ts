import { expect, test } from '@playwright/test'

import { createPostViaApi, newLoggedInUser, signUp } from './helpers'

/**
 * フォローと通知の E2E。
 *
 * フォローする側とされる側の 2 人が要るので、ブラウザのコンテキスト（Cookie の入れ物）を 2 つ作り、
 * それぞれ別のユーザーとしてログインした状態にする。未読のバッジは、通知を既読にしたあとの
 * キャッシュの無効化（`['notifications']` で始まるキー）で消えるので、画面で確かめる。
 *
 * 準備のしかた:
 * - E2E のサーバーは、実行のたびに空のローカル D1（.cloudflare/e2e-state）で起動する（playwright.config.ts）
 * - テストごとに新しいユーザーを作るので、テスト同士は互いのデータに依存しない
 * - `signUp(page.request)` で作ると、`page.request` はブラウザと Cookie を共有するので、
 *   画面はすでにログイン済みになる（ログイン画面の操作は auth.spec.ts で確かめている）
 */
test.describe('フォローと通知', () => {
  // 守るもの: 通知の一意制約（フォロー → 解除を繰り返しても通知は 1 件）、未読数のバッジ、
  // 通知を開いたときの既読化とキャッシュの無効化（バッジが消える）。
  test('フォローすると相手に通知が 1 件だけ届き、通知を開くと未読バッジが消える', async ({
    browser,
  }) => {
    const follower = await newLoggedInUser(browser, 'Follower')
    const target = await newLoggedInUser(browser, 'Target')

    await follower.page.goto(`/profile/${target.user.username}`)
    // 右カラムのおすすめユーザーにも「フォロー」があるので、先に出てくるプロフィールのボタンを押す
    // 押すたびに、ボタンが切り替わる（通信が終わる）のを待ってから次を押す
    await follower.page.getByRole('button', { name: 'フォロー', exact: true }).first().click()
    await follower.page.getByRole('button', { name: 'フォロー解除', exact: true }).click()
    await expect(
      follower.page.getByRole('button', { name: 'フォロー解除', exact: true }),
    ).toBeHidden()
    await follower.page.getByRole('button', { name: 'フォロー', exact: true }).first().click()
    await expect(
      follower.page.getByRole('button', { name: 'フォロー解除', exact: true }),
    ).toBeVisible()

    await target.page.goto('/')
    const notificationsLink = target.page.locator('a[href="/notifications"]')
    await expect(notificationsLink.getByText('1', { exact: true })).toBeVisible()
    await expect(
      target.page.getByRole('link', { name: '通知（未読 1 件）', exact: true }).first(),
    ).toBeVisible()
    await notificationsLink.click()
    await expect(target.page).toHaveURL(/\/notifications$/u)
    await expect(target.page.getByText(`@${follower.user.username}`, { exact: true })).toHaveCount(
      1,
    )
    await expect(notificationsLink.getByText('1', { exact: true })).toBeHidden()

    for (const { context } of [follower, target]) {
      await context.close()
    }
  })

  // 守るもの: 「フォロー中」のタイムラインの集め方。フォローした人の投稿と、フォローした人の
  // リポストの両方が出る。同じ投稿が「投稿」と「リポスト」の両方で出うるときは、新しいリポストの
  // ほうが 1 回だけ出て、「〜さんがリポストしました」が付く。フォローしていない人の投稿は出ない。
  test('「フォロー中」に、フォローした人の投稿とリポストが出て、同じ投稿は 1 回だけ', async ({
    browser,
  }) => {
    const viewer = await newLoggedInUser(browser, 'Viewer')
    const alice = await newLoggedInUser(browser, 'Alice')
    const bob = await newLoggedInUser(browser, 'Bob')
    const stranger = await newLoggedInUser(browser, 'Stranger')
    const run = Date.now().toString(36)
    for (const target of [alice.user, bob.user]) {
      const res = await viewer.context.request.put(`/api/users/${target.username}/follow`)
      expect(res.status(), await res.text()).toBe(200)
    }
    const aliceText = `alice の投稿 ${run}`
    const aliceId = await createPostViaApi(alice.context.request, aliceText)
    await createPostViaApi(bob.context.request, `bob の投稿 ${run}`)
    await createPostViaApi(stranger.context.request, `知らない人の投稿 ${run}`)
    const repost = await bob.context.request.put(`/api/posts/${aliceId}/repost`)
    expect(repost.status(), await repost.text()).toBe(200)

    await viewer.page.goto('/')
    await viewer.page.getByRole('button', { name: 'フォロー中', exact: true }).click()
    await expect(viewer.page.getByText(aliceText, { exact: true })).toHaveCount(1)
    await expect(viewer.page.getByText('Bobさんがリポストしました')).toBeVisible()
    await expect(viewer.page.getByText(`bob の投稿 ${run}`, { exact: true })).toBeVisible()
    await expect(viewer.page.getByText(`知らない人の投稿 ${run}`, { exact: true })).toBeHidden()

    for (const { context } of [viewer, alice, bob, stranger]) {
      await context.close()
    }
  })

  // 守るもの: 通知画面を開いたまま、もう一度「通知」を押したときの既読化（ルートの onStay）。
  // 開いている間に届いた通知のバッジも、押せば消える。
  test('通知画面を開いたまま届いた通知も、もう一度「通知」を押すと既読になる', async ({
    browser,
  }) => {
    const target = await newLoggedInUser(browser, 'Target')
    const follower = await newLoggedInUser(browser, 'Follower')
    await target.page.goto('/notifications')
    await expect(target.page.getByText('通知はありません 🤔')).toBeVisible()

    const res = await follower.context.request.put(`/api/users/${target.user.username}/follow`)
    expect(res.status(), await res.text()).toBe(200)
    // 画面を開いたまま、未読数を取り直させる（タブに戻ったときの再取得と同じ。TanStack Query は
    // visibilitychange でタブに戻ったことを知る）
    const notificationsLink = target.page.locator('a[href="/notifications"]')
    await target.page.evaluate(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })
    await expect(notificationsLink.getByText('1', { exact: true })).toBeVisible()

    await notificationsLink.click()
    await expect(target.page.getByText(`@${follower.user.username}`, { exact: true })).toBeVisible()
    await expect(notificationsLink.getByText('1', { exact: true })).toBeHidden()

    for (const { context } of [target, follower]) {
      await context.close()
    }
  })

  // 守るもの: フォローしたあとの「フォロー中」のタイムラインの無効化（FollowButton の onSuccess）。
  // 一度開いて空だった「フォロー中」も、フォローしたあとに開き直すと、その人の投稿が出る。
  test('フォローすると、一度開いた「フォロー中」にもその人の投稿が出る', async ({ browser }) => {
    const viewer = await newLoggedInUser(browser, 'Viewer')
    const alice = await newLoggedInUser(browser, 'Alice')
    const aliceText = `alice の投稿 ${Date.now().toString(36)}`
    await createPostViaApi(alice.context.request, aliceText)

    await viewer.page.goto('/')
    await viewer.page.getByRole('button', { name: 'フォロー中', exact: true }).click()
    await expect(viewer.page.getByText('まだポストがありません 👻')).toBeVisible()

    // ページを読み直すとキャッシュが消えるので、画面の中のリンクで移動する
    await viewer.page.getByRole('button', { name: 'おすすめ', exact: true }).click()
    await viewer.page.getByRole('link', { name: `@${alice.user.username}`, exact: true }).click()
    await expect(viewer.page).toHaveURL(new RegExp(`/profile/${alice.user.username}$`, 'u'))
    // 右カラムのおすすめユーザーにも「フォロー」があるので、先に出てくるプロフィールのボタンを押す
    await viewer.page.getByRole('button', { name: 'フォロー', exact: true }).first().click()
    await expect(
      viewer.page.getByRole('button', { name: 'フォロー解除', exact: true }),
    ).toBeVisible()

    await viewer.page.getByRole('link', { name: 'ホームに戻る' }).click()
    await viewer.page.getByRole('button', { name: 'フォロー中', exact: true }).click()
    await expect(viewer.page.getByText(aliceText, { exact: true })).toBeVisible()

    for (const { context } of [viewer, alice]) {
      await context.close()
    }
  })

  // 守るもの: フォロー解除したあとの「フォロー中」のタイムラインの無効化（FollowButton の onSuccess）。
  // 一度開いた「フォロー中」に出ていた投稿が、フォロー解除したあとは出なくなる。
  test('フォロー解除すると、一度開いた「フォロー中」からその人の投稿が消える', async ({
    browser,
  }) => {
    const viewer = await newLoggedInUser(browser, 'Viewer')
    const alice = await newLoggedInUser(browser, 'Alice')
    const aliceText = `alice の投稿 ${Date.now().toString(36)}`
    await createPostViaApi(alice.context.request, aliceText)
    const follow = await viewer.context.request.put(`/api/users/${alice.user.username}/follow`)
    expect(follow.status()).toBe(200)

    await viewer.page.goto('/')
    await viewer.page.getByRole('button', { name: 'フォロー中', exact: true }).click()
    const post = viewer.page.getByRole('article').filter({ hasText: aliceText })
    await expect(post).toBeVisible()

    // ページを読み直すとキャッシュが消えるので、画面の中のリンクで移動する
    await post.getByRole('link', { name: `@${alice.user.username}`, exact: true }).click()
    await expect(viewer.page).toHaveURL(new RegExp(`/profile/${alice.user.username}$`, 'u'))
    await viewer.page.getByRole('button', { name: 'フォロー解除', exact: true }).click()
    await expect(
      viewer.page.getByRole('button', { name: 'フォロー', exact: true }).first(),
    ).toBeVisible()

    await viewer.page.getByRole('link', { name: 'ホームに戻る' }).click()
    await viewer.page.getByRole('button', { name: 'フォロー中', exact: true }).click()
    await expect(viewer.page.getByText('まだポストがありません 👻')).toBeVisible()
    await expect(viewer.page.getByText(aliceText, { exact: true })).toBeHidden()

    for (const { context } of [viewer, alice]) {
      await context.close()
    }
  })

  // 守るもの: 右カラムのおすすめユーザーからのフォロー。フォローした人はおすすめから外れ（['users'] の無効化）、
  // その人のプロフィールでは「フォロー解除」になっている。おすすめはランダムなので、先頭の人をフォローする。
  test('おすすめユーザーからフォローすると、おすすめから外れ、プロフィールでもフォロー中になる', async ({
    browser,
  }) => {
    const viewer = await newLoggedInUser(browser, 'Viewer')
    // おすすめに出る人が少なくとも 1 人いるようにする
    const other = await newLoggedInUser(browser, 'Other')

    await viewer.page.goto('/')
    const panel = viewer.page.getByRole('complementary', { name: 'おすすめユーザー' })
    const first = panel.getByRole('listitem').first()
    const handle = await first.getByText(/^@\w+$/u).innerText()
    await first.getByRole('button', { name: 'フォロー', exact: true }).click()
    await expect(panel.getByText(handle, { exact: true })).toBeHidden()

    await viewer.page.goto(`/profile/${handle.slice(1)}`)
    await expect(
      viewer.page.getByRole('button', { name: 'フォロー解除', exact: true }),
    ).toBeVisible()

    for (const { context } of [viewer, other]) {
      await context.close()
    }
  })

  // 守るもの: 通知一覧のページ送り（カーソル方式。1 ページ 20 件）と、「すべての通知を削除」（確認ダイアログを挟む）。
  // 21 人からフォローされると 1 ページ目は 20 件で、「さらに表示」で残りの 1 件が出る。
  test('通知は「さらに表示」で続きを読め、「すべての通知を削除」で空になる', async ({
    browser,
    request,
  }) => {
    const target = await newLoggedInUser(browser, 'Target')
    // `request` は新規登録のたびに Cookie が新しいユーザーに切り替わるので、登録の直後にフォローする
    for (let i = 0; i < 21; i++) {
      await signUp(request, `Follower ${i}`)
      const res = await request.put(`/api/users/${target.user.username}/follow`)
      expect(res.status(), await res.text()).toBe(200)
    }

    await target.page.goto('/notifications')
    const rows = target.page.getByText('さんにフォローされました')
    await expect(rows).toHaveCount(20)
    await target.page.getByRole('button', { name: 'さらに表示' }).click()
    await expect(rows).toHaveCount(21)
    await expect(target.page.getByRole('button', { name: 'さらに表示' })).toBeHidden()

    // 取り消せない操作なので、確認ダイアログを挟む。キャンセルすれば何も消えない
    await target.page.getByRole('button', { name: 'すべての通知を削除' }).click()
    const dialog = target.page.getByRole('dialog', { name: 'すべての通知を削除しますか？' })
    await dialog.getByRole('button', { name: 'キャンセル' }).click()
    await expect(dialog).toBeHidden()
    await expect(rows).toHaveCount(21)

    await target.page.getByRole('button', { name: 'すべての通知を削除' }).click()
    await dialog.getByRole('button', { name: '削除' }).click()
    await expect(target.page.getByText('すべての通知を削除しました')).toBeVisible()
    await expect(target.page.getByText('通知はありません 🤔')).toBeVisible()

    await target.context.close()
  })
})
