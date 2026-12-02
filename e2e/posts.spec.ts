import { expect, test } from '@playwright/test'

import { createPostViaApi, newLoggedInUser, PNG_1X1, signUp } from './helpers'

/**
 * ポスト（タイムラインの無限スクロール・画像付きの投稿・リポスト・削除）の E2E。
 *
 * どれも、画面の操作 → API → D1 / R2 → 画面の更新（TanStack Query のキャッシュの無効化）をまたぐ流れなので、
 * 単体テストや D1 のテストでは確かめきれない。
 *
 * 準備のしかた:
 * - E2E のサーバーは、実行のたびに空のローカル D1（.cloudflare/e2e-state）で起動する（playwright.config.ts）
 * - テストごとに新しいユーザーを作るので、テスト同士は互いのデータに依存しない
 * - `signUp(page.request)` で作ると、`page.request` はブラウザと Cookie を共有するので、
 *   画面はすでにログイン済みになる（ログイン画面の操作は auth.spec.ts で確かめている）
 */
test.describe('ポスト', () => {
  // 守るもの: カーソル方式のページ送り。1 ページ目を読んだあとにポストが増えても、
  // 次のページに同じポストが出ない・抜けない。最後のページで読み込みが止まる。
  test('無限スクロールで最後まで読める。途中でポストが増えても重複も抜けもない', async ({
    page,
  }) => {
    const user = await signUp(page.request)
    const run = `p${Date.now().toString(36)}`
    for (let i = 1; i <= 25; i++) {
      const res = await page.request.post('/api/posts', {
        multipart: { text: `${run} #${String(i).padStart(2, '0')}` },
      })
      expect(res.status(), await res.text()).toBe(201)
    }
    await page.goto(`/profile/${user.username}`)
    const items = page.getByText(new RegExp(`^${run} #\\d{2}$`, 'u'))
    await expect(items).toHaveCount(20)
    // 1 ページ目を読んだあとに 2 件増やす（ページ番号方式なら、次のページで 2 件ずれて重複する）
    for (const extra of ['extra-1', 'extra-2']) {
      await page.request.post('/api/posts', { multipart: { text: `${run} ${extra}` } })
    }
    await page.mouse.wheel(0, 100_000)
    await expect(items).toHaveCount(25)
    for (let i = 1; i <= 25; i++) {
      await expect(
        page.getByText(`${run} #${String(i).padStart(2, '0')}`, { exact: true }),
      ).toHaveCount(1)
    }
  })

  // 守るもの: 次のページの取得に失敗したときの扱い。失敗を伝えて自動では読み直さず（読み直しを繰り返さない）、
  // 「もう一度読み込む」で続きを読める。
  test('次のページの取得に失敗したら知らせ、もう一度読み込める', async ({ page }) => {
    const user = await signUp(page.request)
    const run = `f${Date.now().toString(36)}`
    for (let i = 1; i <= 21; i++) {
      await page.request.post('/api/posts', {
        multipart: { text: `${run} #${String(i).padStart(2, '0')}` },
      })
    }
    const failNextPage = '**/api/posts?*cursor=*'
    await page.route(failNextPage, (route) => route.fulfill({ status: 500, body: 'error' }))
    await page.goto(`/profile/${user.username}`)
    const items = page.getByText(new RegExp(`^${run} #\\d{2}$`, 'u'))
    await expect(items).toHaveCount(20)

    await page.mouse.wheel(0, 100_000)
    // TanStack Query の再試行（3 回）が終わってから失敗が表示される
    await expect(page.getByText('ポストを読み込めませんでした')).toBeVisible({ timeout: 20_000 })

    await page.unroute(failNextPage)
    await page.getByRole('button', { name: 'もう一度読み込む' }).click()
    await expect(items).toHaveCount(21)
    await expect(page.getByText('ポストを読み込めませんでした')).toBeHidden()
  })

  // 守るもの: 画像の保存（R2）と配信（/api/media）、リポスト、削除の確認ダイアログ。
  test('画像付きでポストし、リポストと取り消しをし、確認してから削除できる', async ({ page }) => {
    const user = await signUp(page.request)
    await page.goto('/')
    const text = `画像付きの E2E ポスト ${Date.now()}`
    await page.getByLabel('ポストの本文').fill(text)
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG_1X1 })
    await page.getByRole('button', { name: 'ポストする' }).click()
    await expect(page.getByText('ポストしました', { exact: true })).toBeVisible()
    const post = page.getByRole('article').filter({ hasText: text })
    await expect(post).toHaveAccessibleName(user.fullName)
    const image = post.getByRole('link', { name: '添付画像を開く' }).locator('img')
    await expect(image).toHaveAttribute('src', /^\/api\/media\/posts\//u)
    await expect(image).not.toHaveJSProperty('naturalWidth', 0)
    await post.getByRole('button', { name: 'リポスト（0件）' }).click()
    await expect(post.getByRole('button', { name: 'リポスト（1件）' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await post.getByRole('button', { name: 'リポスト（1件）' }).click()
    await expect(post.getByRole('button', { name: 'リポスト（0件）' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await post.getByRole('button', { name: 'ポストを削除' }).click()
    const dialog = page.getByRole('dialog', { name: 'ポストを削除しますか？' })
    await dialog.getByRole('button', { name: 'キャンセル' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText(text, { exact: true })).toBeVisible()
    await post.getByRole('button', { name: 'ポストを削除' }).click()
    await dialog.getByRole('button', { name: '削除', exact: true }).click()
    await expect(page.getByText('ポストを削除しました', { exact: true })).toBeVisible()
    await expect(page.getByText(text, { exact: true })).toBeHidden()
  })

  // 守るもの: 本文の上限（280 文字）。サーバーの契約（main.tsp の postText）と同じ上限をフォームでも
  // 確かめ、超えたら送信ボタンを押せなくする。以前は SubmitButton が呼び出し側の disabled を
  // 上書きしていて、ボタンを無効にできなかった。
  test('本文が 280 文字を超えると、メッセージが出て送信できない', async ({ page }) => {
    await signUp(page.request)
    await page.goto('/')
    const textarea = page.getByLabel('ポストの本文')
    await textarea.fill('あ'.repeat(281))
    await expect(page.getByText('本文は 280 文字以内で入力してください')).toBeVisible()
    await expect(page.getByRole('button', { name: 'ポストする' })).toBeDisabled()
    await textarea.fill('あ'.repeat(280))
    await expect(page.getByRole('button', { name: 'ポストする' })).toBeEnabled()
  })

  // 守るもの: メンションの上限（10 人）。サーバーの契約（main.tsp の mentionLimitRefine）と同じ数え方を
  // フォームでも確かめ、超えたら送信ボタンを押せなくする。同じユーザーは 1 人と数え、実在しなくても数える。
  // フォームを通さずに送っても、入口の検証が 422 で弾く（黙って 11 人目を捨てない）。
  test('メンションが 10 人を超えると、メッセージが出て送信できず、API も 422 になる', async ({
    page,
  }) => {
    await signUp(page.request)
    await page.goto('/')
    const ten = Array.from({ length: 10 }, (_, index) => `@nobody_${index}`).join(' ')
    const eleven = `${ten} @nobody_10`
    const textarea = page.getByLabel('ポストの本文')
    await textarea.fill(eleven)
    await expect(page.getByText('メンションは 10 人までにしてください')).toBeVisible()
    await expect(page.getByRole('button', { name: 'ポストする' })).toBeDisabled()
    await textarea.fill(`${ten} @NOBODY_0`)
    await expect(page.getByRole('button', { name: 'ポストする' })).toBeEnabled()

    const rejected = await page.request.post('/api/posts', { multipart: { text: eleven } })
    expect(rejected.status(), await rejected.text()).toBe(422)
    expect(await rejected.json()).toMatchObject({
      errors: [{ field: 'text', message: 'メンションは 10 人までにしてください' }],
    })
    const accepted = await page.request.post('/api/posts', { multipart: { text: ten } })
    expect(accepted.status(), await accepted.text()).toBe(201)
  })

  // 守るもの: キーボードでの操作。絵文字ピッカーは、開いたあと Escape で閉じられる。
  test('絵文字ピッカーは Escape で閉じる', async ({ page }) => {
    await signUp(page.request)
    await page.goto('/')
    await page.getByRole('button', { name: '絵文字を追加' }).click()
    const picker = page.locator('.EmojiPickerReact')
    await expect(picker).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(picker).toBeHidden()
  })

  // 守るもの: multipart として読めない本文は、クライアントの誤りとして 422 を返す（500 にしない）。
  test('multipart として読めない本文で投稿すると、500 ではなく 422 が返る', async ({ page }) => {
    await signUp(page.request)
    const res = await page.request.post('/api/posts', {
      headers: { 'Content-Type': 'multipart/form-data; boundary=zz' },
      data: Buffer.from(
        '--zz\r\nContent-Disposition: form-data; name="text"\r\n\r\n終わらない本文',
      ),
    })
    expect(res.status()).toBe(422)
    expect(await res.json()).toMatchObject({ type: '/problems/validation-failed', status: 422 })
  })

  // 守るもの: 削除の権限。他人のポストには削除ボタンを出さず（画面）、API を直接呼んでも
  // 403 で拒否する（サーバー）。画面だけ隠しても、API が通れば消せてしまうので両方を確かめる。
  test('他人のポストは削除できない（ボタンがなく、API も 403）', async ({ browser }) => {
    const owner = await newLoggedInUser(browser, 'Owner')
    const other = await newLoggedInUser(browser, 'Other')
    const text = `他人のポスト ${Date.now()}`
    const postId = await createPostViaApi(owner.context.request, text)

    await other.page.goto(`/profile/${owner.user.username}`)
    await expect(other.page.getByText(text, { exact: true })).toBeVisible()
    await expect(other.page.getByRole('button', { name: 'ポストを削除' })).toHaveCount(0)
    const res = await other.context.request.delete(`/api/posts/${postId}`)
    expect(res.status()).toBe(403)

    await owner.context.close()
    await other.context.close()
  })
})

// 守るもの: 形の決まった入力は、入口の検証（契約から作る zod）で止める。カーソルの形が違う、
// http(s) で始まらない URL は、usecase まで届かずに 422 になる。
test.describe('入口の検証', () => {
  test('形の違うカーソルや URL は、入口の検証で 422 になる', async ({ request }) => {
    await signUp(request)
    const brokenCursor = await request.get('/api/posts?cursor=broken')
    expect(brokenCursor.status()).toBe(422)
    const notHttp = await request.get('/api/link-preview?url=javascript:alert(1)')
    expect(notHttp.status()).toBe(422)
  })
})
