import { type APIRequestContext, expect, test } from '@playwright/test'

import {
  createPostViaApi,
  logInViaForm,
  newLoggedInUser,
  nextRecoveryCode,
  signUp,
} from './helpers'

/** ログインに成功したかを、API に直接問い合わせて返す（UI に依存せず結果だけ見たいとき） */
async function canLogIn(request: APIRequestContext, user: { username: string; password: string }) {
  const res = await request.post('/api/auth/login', {
    data: { username: user.username, password: user.password },
  })
  return res.status() === 200
}

/**
 * アカウント（パスワード変更・アカウント削除）の E2E。
 *
 * どちらもプロフィールの編集モーダルからの操作で、結果は「ログインできるかどうか」で確かめる。
 * ログインできるかは `canLogIn` で API に直接問い合わせる。画面ではなく別のリクエスト（ブラウザの
 * Cookie を持たない `request`）で試すので、今のログイン状態に影響されずに結果だけを見られる。
 *
 * 準備のしかた:
 * - E2E のサーバーは、実行のたびに空のローカル D1（.cloudflare/e2e-state）で起動する（playwright.config.ts）
 * - テストごとに新しいユーザーを作るので、テスト同士は互いのデータに依存しない
 * - ユーザーは `request`（ブラウザと Cookie を共有しない）で作り、画面にはログインフォームから入る。
 *   同じ `request` を、あとで `canLogIn` の確認にも使う
 */
test.describe('アカウント', () => {
  // 守るもの: パスワード変更の流れ全体（フォーム → API → bcrypt で保存し直す）。
  test('パスワードを変えると、古いパスワードではログインできず、新しいパスワードでできる', async ({
    page,
    request,
  }) => {
    const user = await signUp(request)
    await logInViaForm(page, user)
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
    await page.goto(`/profile/${user.username}`)
    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    const dialog = page.getByRole('dialog', { name: 'プロフィールを編集' })
    await dialog.getByLabel('現在のパスワード', { exact: true }).fill(user.password)
    await dialog.getByLabel('新しいパスワード', { exact: true }).fill('newpassw0rd')
    await dialog.getByLabel('2 段階認証のコード', { exact: true }).fill(nextRecoveryCode(user))
    await dialog.getByRole('button', { name: '保存' }).click()
    await expect(page.getByText('プロフィールを更新しました', { exact: true })).toBeVisible()

    expect(await canLogIn(request, user)).toBe(false)
    expect(await canLogIn(request, { ...user, password: 'newpassw0rd' })).toBe(true)
  })

  // 守るもの: ステップアップ認証。ログイン中の画面を他人に触られ、パスワードを知られていても、
  // 2 段階認証のコードがなければパスワードは変えられない（403。ログインしたまま理由を出す）。
  test('2 段階認証のコードを間違えると、パスワードは変わらない', async ({ page, request }) => {
    const user = await signUp(request)
    await logInViaForm(page, user)
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
    await page.goto(`/profile/${user.username}`)
    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    const dialog = page.getByRole('dialog', { name: 'プロフィールを編集' })
    await dialog.getByLabel('現在のパスワード', { exact: true }).fill(user.password)
    await dialog.getByLabel('新しいパスワード', { exact: true }).fill('newpassw0rd')
    await dialog.getByLabel('2 段階認証のコード', { exact: true }).fill('000000')
    await dialog.getByRole('button', { name: '保存' }).click()

    await expect(
      dialog.getByText('現在のパスワードか 2 段階認証のコードが正しくありません'),
    ).toBeVisible()
    expect(await canLogIn(request, user)).toBe(true)

    const withoutCode = await page.request.patch('/api/users/me', {
      multipart: { currentPassword: user.password, newPassword: 'newpassw0rd' },
    })
    expect(withoutCode.status()).toBe(400)
  })

  // 守るもの: アカウント削除で Cookie が消え、ログイン画面に戻り、二度とログインできない。
  test('アカウントを削除するとログイン画面に戻り、もうログインできない', async ({
    page,
    request,
  }) => {
    const user = await signUp(request)
    await logInViaForm(page, user)
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
    await page.goto(`/profile/${user.username}`)
    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    await page.getByRole('button', { name: 'アカウントを削除' }).click()
    const dialog = page.getByRole('dialog', { name: 'アカウントを削除' })
    await dialog.getByLabel('現在のパスワード', { exact: true }).fill(user.password)
    await dialog.getByLabel('2 段階認証のコード', { exact: true }).fill(nextRecoveryCode(user))
    await dialog.getByRole('button', { name: '完全に削除する' }).click()

    await expect(page.getByText('アカウントを削除しました', { exact: true })).toBeVisible()
    await expect(page).toHaveURL(/\/login$/u)
    const cookies = await page.context().cookies()
    expect(cookies.find((c) => c.name === '__Host-access')).toBeUndefined()
    expect(await canLogIn(request, user)).toBe(false)
  })

  // 守るもの: 再認証の失敗とセッション切れの区別。現在のパスワードが違うときは 403 で、ログインしたまま
  // 「現在のパスワードか 2 段階認証のコードが正しくありません」と表示する（401 はセッションがない・無効なときだけ）。
  test('現在のパスワードを間違えると、ログインしたまま理由が表示され、アカウントは消えない', async ({
    browser,
    page,
    request,
  }) => {
    const user = await signUp(request)
    await logInViaForm(page, user)
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
    await page.goto(`/profile/${user.username}`)
    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    await page.getByRole('button', { name: 'アカウントを削除' }).click()
    const dialog = page.getByRole('dialog', { name: 'アカウントを削除' })
    await dialog.getByLabel('現在のパスワード', { exact: true }).fill('wrong-password')
    await dialog.getByLabel('2 段階認証のコード', { exact: true }).fill(nextRecoveryCode(user))
    await dialog.getByRole('button', { name: '完全に削除する' }).click()

    await expect(
      dialog.getByText('現在のパスワードか 2 段階認証のコードが正しくありません'),
    ).toBeVisible()
    expect(await canLogIn(request, user)).toBe(true)

    const wrong = await page.request.delete('/api/users/me', {
      data: { currentPassword: 'wrong-password', secondFactorCode: '000000' },
    })
    expect(wrong.status()).toBe(403)
    expect(await wrong.json()).toMatchObject({
      type: '/problems/reauthentication-failed',
      field: 'currentPassword',
    })
    // signUp で使った request は Cookie を持っているので、Cookie のない新しいコンテキストから送る
    const anonymousContext = await browser.newContext()
    const anonymous = await anonymousContext.request.delete('/api/users/me', {
      data: { currentPassword: 'wrong-password', secondFactorCode: '000000' },
    })
    expect(anonymous.status()).toBe(401)
    await anonymousContext.close()
  })

  // 守るもの: ログイン中の画面からのパスワードの総当たりの防止。再認証でのパスワードとコードの照合は、
  // まとめて 1 人あたり 60 秒に 10 回まで（超えると 429）。
  test('再認証でパスワードを間違え続けると、しばらく試せなくなる', async ({ request }) => {
    const user = await signUp(request)
    const statuses = []
    for (let attempt = 0; attempt < 11; attempt++) {
      const res = await request.delete('/api/users/me', {
        data: { currentPassword: 'wrong-password', secondFactorCode: '000000' },
      })
      statuses.push(res.status())
    }
    expect(statuses.slice(0, 9)).toStrictEqual(Array.from({ length: 9 }, () => 403))
    expect(statuses.at(-1)).toBe(429)
    expect(await canLogIn(request, user)).toBe(true)
  })

  // 守るもの: アカウント削除のカスケード（投稿・フォローなどがまとめて消える）と、存在しない
  // ユーザーのプロフィールを開いたときの 404 の表示（「ユーザーが見つかりません」）。
  // 削除そのものの画面操作は上のテストで確かめているので、ここでは API で削除する。
  test('アカウントを削除すると、ほかの人からプロフィールもポストも見えなくなる', async ({
    browser,
  }) => {
    const owner = await newLoggedInUser(browser, 'Owner')
    const viewer = await newLoggedInUser(browser, 'Viewer')
    const text = `消えるポスト ${Date.now()}`
    await createPostViaApi(owner.context.request, text)

    await viewer.page.goto(`/profile/${owner.user.username}`)
    await expect(viewer.page.getByText(text, { exact: true })).toBeVisible()

    const res = await owner.context.request.delete('/api/users/me', {
      data: {
        currentPassword: owner.user.password,
        secondFactorCode: nextRecoveryCode(owner.user),
      },
    })
    expect(res.status(), await res.text()).toBe(204)

    await viewer.page.reload()
    await expect(viewer.page.getByText('ユーザーが見つかりません')).toBeVisible()
    await viewer.page.goto('/')
    await expect(viewer.page.getByText(text, { exact: true })).toBeHidden()

    await owner.context.close()
    await viewer.context.close()
  })
})
