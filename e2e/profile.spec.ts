import { expect, test } from '@playwright/test'

import { createPostViaApi, PNG_1X1, signUp } from './helpers'

/**
 * プロフィール（表示名・自己紹介・リンク・プロフィール画像）の編集の E2E。
 *
 * 編集は multipart/form-data の PATCH /api/users/me で、成功すると `/auth/me`・`users`・`posts` のキャッシュを
 * 無効化して画面を更新する。フォームの検証・サーバーの契約・R2 への保存・キャッシュの更新をまたぐので、
 * ブラウザで確かめる。
 *
 * 準備のしかた:
 * - E2E のサーバーは、実行のたびに空のローカル D1（.cloudflare/e2e-state）で起動する（playwright.config.ts）
 * - テストごとに新しいユーザーを作るので、テスト同士は互いのデータに依存しない
 * - `signUp(page.request)` で作ると、`page.request` はブラウザと Cookie を共有するので、
 *   画面はすでにログイン済みになる
 */
test.describe('プロフィールの編集', () => {
  // 守るもの: 更新後のキャッシュの無効化。プロフィールの表示（`users`）とサイドバーの自分の名前
  // （`/auth/me`）の両方が、再読み込みせずに新しい値になる。
  test('表示名・自己紹介・リンクを変えると、プロフィールとサイドバーに反映される', async ({
    page,
  }) => {
    const user = await signUp(page.request)
    await page.goto(`/profile/${user.username}`)
    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    const dialog = page.getByRole('dialog', { name: 'プロフィールを編集' })
    await dialog.getByLabel('表示名', { exact: true }).fill('新しい名前')
    await dialog.getByLabel('自己紹介', { exact: true }).fill('E2E で書いた自己紹介')
    await dialog.getByLabel('リンク', { exact: true }).fill('https://example.com/me')
    await dialog.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('プロフィールを更新しました', { exact: true })).toBeVisible()

    await expect(page.getByText('E2E で書いた自己紹介')).toBeVisible()
    await expect(page.getByRole('link', { name: 'https://example.com/me' })).toHaveAttribute(
      'href',
      'https://example.com/me',
    )
    // 新しい表示名が 3 か所に出る: 上部の見出し・プロフィールの名前（どちらも `users` のキャッシュ）と、
    // サイドバーの自分の名前（`/auth/me` のキャッシュ）。どちらかの無効化が抜けると 3 か所にならない
    await expect(page.getByText('新しい名前', { exact: true })).toHaveCount(3)
  })

  // 守るもの: 保存せずに閉じた入力が残らない。次に開いたときは、今のプロフィールの値から始まる。
  test('編集モーダルを保存せずに閉じると、入力は捨てられる', async ({ page }) => {
    const user = await signUp(page.request, '元の名前')
    await page.goto(`/profile/${user.username}`)
    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    const dialog = page.getByRole('dialog', { name: 'プロフィールを編集' })
    await dialog.getByLabel('表示名', { exact: true }).fill('保存しない名前')
    await dialog.getByRole('button', { name: '閉じる' }).click()
    await expect(dialog).toBeHidden()

    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    await expect(dialog.getByLabel('表示名', { exact: true })).toHaveValue('元の名前')
  })

  // 守るもの: 編集モーダルから「アカウントを削除」に移ったときも、入力を捨てる。
  // 入力した現在のパスワードが、次に編集を開いたときに残らない。
  test('「アカウントを削除」に移ってから戻ると、編集の入力は捨てられている', async ({ page }) => {
    const user = await signUp(page.request, '元の名前')
    await page.goto(`/profile/${user.username}`)
    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    const dialog = page.getByRole('dialog', { name: 'プロフィールを編集' })
    await dialog.getByLabel('表示名', { exact: true }).fill('保存しない名前')
    await dialog.getByLabel('現在のパスワード', { exact: true }).fill(user.password)
    await dialog.getByRole('button', { name: 'アカウントを削除' }).click()
    const deleteDialog = page.getByRole('dialog', { name: 'アカウントを削除' })
    await deleteDialog.getByRole('button', { name: '閉じる' }).click()
    await expect(deleteDialog).toBeHidden()

    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    await expect(dialog.getByLabel('表示名', { exact: true })).toHaveValue('元の名前')
    await expect(dialog.getByLabel('現在のパスワード', { exact: true })).toHaveValue('')
  })

  // 守るもの: ポストのキャッシュの無効化。ポストには投稿者の表示名が埋め込まれているので、
  // 表示名を変えたら、すでに表示している自分のポストも再読み込みせずに新しい名前になる。
  test('表示名を変えると、自分のポストの投稿者名も変わる', async ({ page }) => {
    const user = await signUp(page.request, '古い名前')
    await createPostViaApi(page.request, '名前が変わる前のポスト')
    await page.goto(`/profile/${user.username}`)
    await expect(page.getByText('名前が変わる前のポスト')).toBeVisible()

    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    const dialog = page.getByRole('dialog', { name: 'プロフィールを編集' })
    await dialog.getByLabel('表示名', { exact: true }).fill('新しい名前')
    await dialog.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('プロフィールを更新しました', { exact: true })).toBeVisible()

    // 見出し・プロフィールの名前・サイドバーに加えて、ポストの投稿者名にも出るので 4 か所。
    // ポストの無効化が抜けると、ポストだけ「古い名前」のまま残る
    await expect(page.getByText('新しい名前', { exact: true })).toHaveCount(4)
    await expect(page.getByText('古い名前', { exact: true })).toHaveCount(0)
  })

  // 守るもの: 入力の検証。表示名は空にできない。リンクは http:// / https:// だけ（`javascript:` を
  // 許すと、プロフィールのリンクを押した人の画面でスクリプトが動く）。どちらもフォームで止まり、保存されない。
  // エラーの文は aria-describedby で入力欄とつながっている。
  test('表示名を空にしたり、リンクに javascript: を入れたりすると保存されない', async ({
    page,
  }) => {
    const user = await signUp(page.request)
    await page.goto(`/profile/${user.username}`)
    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    const dialog = page.getByRole('dialog', { name: 'プロフィールを編集' })
    await dialog.getByLabel('表示名', { exact: true }).fill('')
    // javascript: の URL が弾かれることを確かめるため、わざと入力する
    // eslint-disable-next-line no-script-url
    await dialog.getByLabel('リンク', { exact: true }).fill('javascript:alert(1)')
    await dialog.getByRole('button', { name: '保存' }).click()

    const fullName = dialog.getByLabel('表示名', { exact: true })
    await expect(fullName).toHaveAccessibleDescription('表示名を入力してください')
    await expect(fullName).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByLabel('リンク', { exact: true })).toHaveAccessibleDescription(
      'リンクは http:// または https:// で始まる URL を入力してください',
    )
    await expect(page.getByText('プロフィールを更新しました', { exact: true })).toBeHidden()
  })

  // 守るもの: プロフィール画像の R2 への保存と配信。保存すると、アイコンが /api/media/avatars/ の
  // 画像に変わり、ブラウザが実際に読み込める（naturalWidth が 0 より大きい）。
  test('プロフィール画像を変えると、保存した画像が表示される', async ({ page }) => {
    const user = await signUp(page.request)
    await page.goto(`/profile/${user.username}`)
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'プロフィール画像を変更' }).click(),
    ])
    await chooser.setFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: PNG_1X1 })
    const preview = page.locator('img[src^="blob:"]')
    await expect(preview).toBeVisible()
    await expect(preview).not.toHaveJSProperty('naturalWidth', 0)
    await page.getByRole('button', { name: '画像を保存' }).click()
    await expect(page.getByText('プロフィールを更新しました', { exact: true })).toBeVisible()

    const avatar = page.locator('img[src^="/api/media/avatars/"]').first()
    await expect(avatar).toBeVisible()
    await expect(avatar).not.toHaveJSProperty('naturalWidth', 0)
  })

  // 守るもの: カバー画像の R2 への保存と配信。保存すると、カバー画像が /api/media/covers/ の画像に変わり、
  // ブラウザが実際に読み込める。プロフィール画像とは別の項目（coverImg）なので、それぞれ確かめる。
  test('カバー画像を変えると、保存した画像が表示される', async ({ page }) => {
    const user = await signUp(page.request)
    await page.goto(`/profile/${user.username}`)
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'カバー画像を変更' }).click(),
    ])
    await chooser.setFiles({ name: 'cover.png', mimeType: 'image/png', buffer: PNG_1X1 })
    const cover = page.getByRole('img', { name: 'カバー画像', exact: true })
    await expect(cover).toHaveAttribute('src', /^blob:/u)
    await page.getByRole('button', { name: '画像を保存' }).click()
    await expect(page.getByText('プロフィールを更新しました', { exact: true })).toBeVisible()

    await expect(cover).toHaveAttribute('src', /^\/api\/media\/covers\//u)
    await expect(cover).not.toHaveJSProperty('naturalWidth', 0)
    // 右カラム（aside）のおすすめユーザーはランダムで、プロフィール画像を持つ人が出ることがあるので除く
    await expect(
      page.locator('img[src^="/api/media/avatars/"]').and(page.locator(':not(aside *)')),
    ).toHaveCount(0)
  })
})
