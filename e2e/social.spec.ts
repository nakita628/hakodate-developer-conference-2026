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
    // 右カラム（aside）のおすすめユーザーにも「フォロー」があるので、プロフィールのボタンだけを見る。
    // 通信中はボタンの名前が消えてスピナーになるので、押すたびに、次の名前のボタンが出るのを待ってから押す
    const profileButton = (name: string) =>
      follower.page
        .getByRole('button', { name, exact: true })
        .and(follower.page.locator(':not(aside *)'))
    await profileButton('フォロー').click()
    await profileButton('フォロー解除').click()
    await profileButton('フォロー').click()
    await expect(profileButton('フォロー解除')).toBeVisible()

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
    // 右カラム（aside）のおすすめユーザーにも「フォロー」があるので、プロフィールのボタンだけを見る
    await viewer.page
      .getByRole('button', { name: 'フォロー', exact: true })
      .and(viewer.page.locator(':not(aside *)'))
      .click()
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

  // 守るもの: メンションの補完（`@` に続けて打つと候補が出て、Enter で `@ユーザー名 ` に置き換わる）、
  // 実在するユーザーへのメンションだけがプロフィールへのリンクになること、メンションされた人にだけ
  // 通知が届くこと（自分へのメンションでは届かない）、投稿を消すと通知も消えること（外部キーのカスケード）。
  test('@ で候補から選んでメンションすると、リンクになり、相手に通知が届く', async ({
    browser,
  }) => {
    const author = await newLoggedInUser(browser, 'Author')
    const target = await newLoggedInUser(browser, 'Mentioned')
    const run = Date.now().toString(36)

    await author.page.goto('/')
    const textarea = author.page.getByLabel('ポストの本文')
    // 大文字で打っても、小文字のユーザー名が候補に出る（大文字・小文字を区別しない）
    await textarea.pressSequentially(`@${target.user.username.toUpperCase()}`)
    const option = author.page.getByRole('option', { name: `@${target.user.username}` })
    await expect(option).toHaveAttribute('aria-selected', 'true')
    await textarea.press('Enter')
    await expect(textarea).toHaveValue(`@${target.user.username} `)
    await expect(author.page.getByRole('listbox', { name: 'メンションの候補' })).toBeHidden()
    const rest = `と @nobody_${run} と @${author.user.username} へ ${run}`
    await textarea.pressSequentially(rest)
    // 存在しないユーザー名では候補が出ないので、Escape を押さなくてもそのまま送れる
    await author.page.getByRole('button', { name: 'ポストする' }).click()
    await expect(author.page.getByText('ポストしました', { exact: true })).toBeVisible()

    const post = author.page.getByRole('article').filter({ hasText: run })
    await expect(
      post.getByRole('link', { name: `@${target.user.username}`, exact: true }),
    ).toHaveAttribute('href', `/profile/${target.user.username}`)
    await expect(post.getByRole('link', { name: `@nobody_${run}` })).toHaveCount(0)

    // 相手には 1 件届き、本文が添えられる。自分へのメンションでは通知は作られない
    await target.page.goto('/notifications')
    const notification = target.page.getByRole('listitem').filter({ hasText: run })
    await expect(notification.getByText('さんにメンションされました')).toBeVisible()
    await expect(notification.getByText(`@${author.user.username}`, { exact: true })).toBeVisible()
    const own = await author.context.request.get('/api/notifications')
    expect(await own.json()).toMatchObject({ items: [], unreadCount: 0 })

    // 投稿を消すと、メンションの通知も消える
    const posts = await author.context.request.get(`/api/posts?author=${author.user.username}`)
    const page: unknown = await posts.json()
    const postId = String(
      Reflect.get(Object(Reflect.get(Object(Reflect.get(Object(page), 'items')), 0)), 'id'),
    )
    const removed = await author.context.request.delete(`/api/posts/${postId}`)
    expect(removed.status(), await removed.text()).toBe(204)
    const after = await target.context.request.get('/api/notifications')
    expect(await after.json()).toMatchObject({ items: [], unreadCount: 0 })

    for (const { context } of [author, target]) {
      await context.close()
    }
  })

  // 守るもの: 補完の検索語の検証（英数字とアンダースコア 15 文字以内）と、`_` を「任意の 1 文字」として
  // 扱わないこと（LIKE ではなく範囲で探している）。
  test('ユーザー名の補完は先頭の一致だけを返し、形の違う検索語は 422 になる', async ({
    request,
  }) => {
    const user = await signUp(request)
    const hit = await request.get(`/api/users?q=${user.username.slice(0, -1)}`)
    expect(hit.status(), await hit.text()).toBe(200)
    expect(await hit.json()).toContainEqual({
      id: expect.any(String),
      username: user.username,
      fullName: user.fullName,
      profileImg: null,
    })
    const wildcard = await request.get(`/api/users?q=${'_'.repeat(user.username.length)}`)
    expect(await wildcard.json()).toStrictEqual([])
    for (const q of ['', 'a b', 'a'.repeat(16), '%']) {
      const res = await request.get(`/api/users?q=${encodeURIComponent(q)}`)
      expect(res.status(), q).toBe(422)
    }
  })

  // 守るもの: フォロワー / フォロー中の一覧。プロフィールの人数から開け、フォローした日時の新しい順に並び、
  // 末尾までスクロールすると続き（21 人目）が読める。一覧からフォローすると、ボタンと「フォロー中」の一覧に反映される。
  test('フォロワーの一覧を無限スクロールで最後まで読め、一覧からフォローし返せる', async ({
    browser,
  }) => {
    const target = await newLoggedInUser(browser, 'Target')
    const followers = await browser.newContext()
    const names = Array.from({ length: 21 }, (_, index) => `Follower ${index}`)
    for (const name of names) {
      // signUp のたびに followers.request の Cookie がそのユーザーのものに入れ替わる
      await signUp(followers.request, name)
      const res = await followers.request.put(`/api/users/${target.user.username}/follow`)
      expect(res.status(), await res.text()).toBe(200)
    }

    await target.page.goto(`/profile/${target.user.username}`)
    await target.page.getByRole('link', { name: '21 フォロワー' }).click()
    await expect(target.page).toHaveURL(
      new RegExp(`/profile/${target.user.username}/followers$`, 'u'),
    )
    // 右カラム（aside）のおすすめユーザーにも同じ人が出るので、一覧の行だけを見る
    const rows = target.page
      .getByRole('listitem')
      .filter({ hasText: /Follower \d+/u })
      .and(target.page.locator(':not(aside *)'))
    await expect(rows.first()).toContainText('Follower 20')
    await expect(rows).toHaveCount(20)
    await rows.last().scrollIntoViewIfNeeded()
    await expect(rows).toHaveCount(21)
    await expect(rows.last()).toContainText('Follower 0')

    await rows.first().getByRole('button', { name: 'フォロー', exact: true }).click()
    await expect(
      rows.first().getByRole('button', { name: 'フォロー解除', exact: true }),
    ).toBeVisible()
    await target.page.getByRole('link', { name: 'フォロー中', exact: true }).click()
    await expect(target.page).toHaveURL(
      new RegExp(`/profile/${target.user.username}/following$`, 'u'),
    )
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Follower 20')

    for (const context of [target.context, followers]) {
      await context.close()
    }
  })

  // 守るもの: 一覧のページ送り（カーソル）。1 件ずつ読んでも重複も抜けもなく、自分以外のユーザーの一覧では
  // isFollowing が「閲覧者がその人をフォローしているか」になる。存在しないユーザーの一覧は 404。
  test('フォロー中の一覧はカーソルで続きを読め、存在しないユーザーでは 404 になる', async ({
    browser,
  }) => {
    const viewer = await newLoggedInUser(browser, 'Viewer')
    const alice = await newLoggedInUser(browser, 'Alice')
    const bob = await newLoggedInUser(browser, 'Bob')
    for (const who of [alice.user, bob.user]) {
      const res = await viewer.context.request.put(`/api/users/${who.username}/follow`)
      expect(res.status(), await res.text()).toBe(200)
    }
    // bob から見た viewer のフォロー中: 新しい順に bob（自分）→ alice。bob は alice をフォローしていない
    const path = `/api/users/${viewer.user.username}/following`
    const first = await bob.context.request.get(`${path}?rows=1`)
    expect(first.status(), await first.text()).toBe(200)
    const firstPage: unknown = await first.json()
    expect(firstPage).toMatchObject({
      items: [{ username: bob.user.username, isFollowing: false }],
    })
    const cursor = String(Reflect.get(Object(firstPage), 'nextCursor'))
    const second = await bob.context.request.get(
      `${path}?rows=1&cursor=${encodeURIComponent(cursor)}`,
    )
    expect(await second.json()).toMatchObject({
      items: [{ username: alice.user.username, isFollowing: false, followersCount: 1 }],
    })
    const followers = await viewer.context.request.get(
      `/api/users/${alice.user.username}/followers`,
    )
    expect(await followers.json()).toMatchObject({
      items: [{ username: viewer.user.username }],
      nextCursor: null,
    })
    const missing = await viewer.context.request.get('/api/users/nobody_here/followers')
    expect(missing.status()).toBe(404)

    for (const { context } of [viewer, alice, bob]) {
      await context.close()
    }
  })
})
