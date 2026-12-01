import { type BrowserContext, expect, test } from '@playwright/test'
import * as z from 'zod'

import { logInViaApi, newLoggedInUser, nextRecoveryCode } from './helpers'

/**
 * ログインの状態（アクセストークンとリフレッシュトークン）の E2E。
 *
 * アクセストークン（15 分）が切れるのを待つ代わりに、その Cookie を消して、すぐリフレッシュの経路を通す。
 */

async function readCookie(context: BrowserContext, name: string) {
  const cookies = await context.cookies()
  return cookies.find((cookie) => cookie.name === name)
}

test.describe('ログインの状態', () => {
  // 守るもの: 2 つのトークンの Cookie の属性。どちらも JavaScript から読めず（HttpOnly）、HTTPS だけで送られ、
  // ほかのサイトからのリクエストには付かない（SameSite=Strict）。
  test('ログインすると、アクセストークンとリフレッシュトークンの 2 つの Cookie が発行される', async ({
    browser,
  }) => {
    const { context } = await newLoggedInUser(browser, 'Cookie User')
    for (const name of ['__Host-access', '__Host-refresh']) {
      const cookie = await readCookie(context, name)
      expect(cookie, name).toBeDefined()
      expect(cookie?.httpOnly, name).toBe(true)
      expect(cookie?.secure, name).toBe(true)
      expect(cookie?.sameSite, name).toBe('Strict')
      expect(cookie?.path, name).toBe('/')
    }
    await context.close()
  })

  // 守るもの: アクセストークンが切れても、ログインし直さずに使い続けられる（auth ミドルウェアのリフレッシュ）。
  // リフレッシュのたびにリフレッシュトークンも入れ替わる（ローテーション）。
  test('アクセストークンが切れても、リフレッシュトークンで使い続けられる', async ({ browser }) => {
    const { context, page } = await newLoggedInUser(browser, 'Refresh User')
    const before = await readCookie(context, '__Host-refresh')
    await context.clearCookies({ name: '__Host-access' })

    await page.goto('/')
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
    expect(await readCookie(context, '__Host-access')).toBeDefined()
    const after = await readCookie(context, '__Host-refresh')
    expect(after?.value).not.toBe(before?.value)
    await context.close()
  })

  // 守るもの: パスワードを変えたら、ほかの端末のログインを取り消す（パスワードが漏れていても、盗んだ人は使えなくなる）。
  // 変えた端末は、新しいトークンをもらって使い続けられる。
  test('パスワードを変えると、ほかの端末はログインし直しになる', async ({ browser }) => {
    const a = await newLoggedInUser(browser, 'Password User')
    const b = await browser.newContext()
    await logInViaApi(b.request, a.user)

    const changed = await a.context.request.patch('/api/users/me', {
      multipart: {
        currentPassword: a.user.password,
        newPassword: 'new-passw0rd',
        secondFactorCode: nextRecoveryCode(a.user),
      },
    })
    expect(changed.status()).toBe(200)

    await a.context.clearCookies({ name: '__Host-access' })
    await a.page.goto('/')
    await expect(a.page.getByRole('button', { name: 'ログアウト' })).toBeVisible()

    await b.clearCookies({ name: '__Host-access' })
    const bPage = await b.newPage()
    await bPage.goto('/')
    await expect(bPage).toHaveURL(/\/login$/u)

    await a.context.close()
    await b.close()
  })

  // 守るもの: ログアウトしたら、この端末のリフレッシュトークンをサーバー側でも取り消す。
  // 盗まれていたリフレッシュトークンを戻されても、もう使えない。
  test('ログアウトしたリフレッシュトークンは、もう使えない', async ({ browser }) => {
    const { context, page } = await newLoggedInUser(browser, 'Logout User')
    const cookies = await context.cookies()
    const saved = cookies.filter((cookie) => cookie.name === '__Host-refresh')
    expect(saved).toHaveLength(1)
    await page.goto('/')
    await page.getByRole('button', { name: 'ログアウト' }).click()
    await expect(page).toHaveURL(/\/login$/u)

    await context.addCookies(
      saved.map((cookie) => ({
        name: cookie.name,
        value: cookie.value,
        // __Host- の Cookie は Secure が必須なので https として入れる（Chrome は localhost の http にも送る）
        url: 'https://localhost:3000',
        httpOnly: true,
        secure: true,
        sameSite: 'Strict' as const,
      })),
    )
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/u)
    await context.close()
  })

  // 守るもの: 「すべての端末からログアウト」で、ほかの端末のログインも取り消す。
  test('すべての端末からログアウトすると、ほかの端末もログインし直しになる', async ({
    browser,
  }) => {
    const a = await newLoggedInUser(browser, 'All User')
    const b = await browser.newContext()
    await logInViaApi(b.request, a.user)

    await a.page.goto(`/profile/${a.user.username}`)
    await a.page.getByRole('button', { name: 'プロフィールを編集' }).click()
    await a.page.getByRole('button', { name: 'すべての端末からログアウト' }).click()
    await expect(a.page).toHaveURL(/\/login$/u)

    await b.clearCookies({ name: '__Host-access' })
    const bPage = await b.newPage()
    await bPage.goto('/')
    await expect(bPage).toHaveURL(/\/login$/u)

    await a.context.close()
    await b.close()
  })

  // 守るもの: ログイン中の端末の一覧と、端末ごとのログアウト。この端末には「この端末」と出てログアウトの
  // ボタンはなく、ほかの端末だけを選んで取り消せる。取り消した端末はログインし直しになり、この端末はそのまま。
  // ほかの人の端末の ID を送っても、何も取り消されない。
  test('ログイン中の端末を一覧で見て、ほかの端末だけをログアウトさせられる', async ({
    browser,
  }) => {
    const a = await newLoggedInUser(browser, 'Devices User')
    const b = await browser.newContext({ userAgent: 'E2E Other Device' })
    await logInViaApi(b.request, a.user)
    const stranger = await newLoggedInUser(browser, 'Stranger')

    const res = await a.context.request.get('/api/auth/devices')
    expect(res.status()).toBe(200)
    const devices = z
      .array(z.object({ id: z.string(), current: z.boolean() }).readonly())
      .readonly()
      .parse(await res.json())
    expect(devices).toHaveLength(2)
    const otherId = devices.find((device) => !device.current)?.id
    const notMine = await stranger.context.request.delete(`/api/auth/devices/${otherId}`)
    expect(notMine.status()).toBe(204)

    await a.page.goto(`/profile/${a.user.username}`)
    await a.page.getByRole('button', { name: 'プロフィールを編集' }).click()
    const list = a.page.getByRole('list', { name: 'ログイン中の端末' })
    await expect(list.getByRole('listitem')).toHaveCount(2)
    await expect(list.getByText('この端末', { exact: true })).toHaveCount(1)
    const other = list.getByRole('listitem').filter({ hasText: 'E2E Other Device' })
    await other.getByRole('button', { name: 'ログアウト' }).click()
    await expect(a.page.getByText('端末をログアウトしました', { exact: true })).toBeVisible()
    await expect(list.getByRole('listitem')).toHaveCount(1)

    await b.clearCookies({ name: '__Host-access' })
    const bPage = await b.newPage()
    await bPage.goto('/')
    await expect(bPage).toHaveURL(/\/login$/u)
    const stillMine = await a.context.request.get('/api/auth/me')
    expect(stillMine.status()).toBe(200)

    for (const context of [a.context, b, stranger.context]) {
      await context.close()
    }
  })

  // 守るもの: 同時にログインできる端末は 5 台まで。6 台目でログインすると、いちばん長く使っていない端末が
  // 取り消される（理由は記録に残る）。
  test('6 台目でログインすると、いちばん長く使っていない端末がログアウトされる', async ({
    browser,
  }) => {
    const first = await newLoggedInUser(browser, 'Device User')
    const others = await Promise.all(Array.from({ length: 4 }, () => browser.newContext()))
    const latest = await browser.newContext()
    for (const context of [...others, latest]) {
      await logInViaApi(context.request, first.user)
    }

    await first.context.clearCookies({ name: '__Host-access' })
    await first.page.goto('/')
    await expect(first.page).toHaveURL(/\/login$/u)

    await latest.clearCookies({ name: '__Host-access' })
    const latestPage = await latest.newPage()
    await latestPage.goto('/')
    await expect(latestPage.getByRole('button', { name: 'ログアウト' })).toBeVisible()

    await first.context.close()
    await latest.close()
    await Promise.all(others.map((context) => context.close()))
  })
})
