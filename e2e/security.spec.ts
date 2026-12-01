import { expect, test } from '@playwright/test'

import { signUp } from './helpers'

/**
 * ブラウザ向けの守り（別のサイトからの書き込みの拒否と、セキュリティヘッダー）の E2E。
 */

test.describe('別のサイトからの書き込み', () => {
  // 守るもの: CSRF の 2 つ目の守り（Hono の csrf）。Cookie が付いていても、別のサイトから届いた書き込みは実行しない。
  test('Origin がほかのサイトの書き込みは 403 になる', async ({ page }) => {
    await signUp(page.request)
    const res = await page.request.post('/api/posts', {
      headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' },
      multipart: { text: '別のサイトから' },
    })
    expect(res.status()).toBe(403)
    expect(res.headers()['content-type']).toContain('application/problem+json')
    const sameSite = await page.request.post('/api/posts', {
      headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'same-site' },
      multipart: { text: '別のサブドメインから' },
    })
    expect(sameSite.status()).toBe(403)
  })

  // 守るもの: 本文のない書き込み（ログアウトなど）も確かめる。Origin も Sec-Fetch-Site もなければ通さない。
  test('Origin も Sec-Fetch-Site もない書き込みは 403 になる', async ({ playwright, baseURL }) => {
    const bare = await playwright.request.newContext({ extraHTTPHeaders: {} })
    const res = await bare.post(new URL('/api/auth/logout', baseURL).href)
    expect(res.status()).toBe(403)
    await bare.dispose()
  })

  // 守るもの: 同じサイトの画面からの書き込みと、読み取りは止めない。
  test('同じオリジンの書き込みと、別のサイトからの読み取りは通る', async ({ page }) => {
    await signUp(page.request)
    const sameOrigin = await page.request.post('/api/posts', {
      headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'same-origin' },
      multipart: { text: '同じサイトから' },
    })
    expect(sameOrigin.status()).toBe(201)
    const byOrigin = await page.request.post('/api/posts', {
      multipart: { text: '同じサイトから' },
    })
    expect(byOrigin.status()).toBe(201)
    const read = await page.request.get('/api/posts', {
      headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' },
    })
    expect(read.status()).toBe(200)
  })
})

test.describe('セキュリティヘッダー', () => {
  // 守るもの: 画面（index.html）が、ほかのサイトのスクリプトを読まず、ほかのサイトの枠の中に表示されない。
  // クライアントのルーティングで index.html を返すパス（/login）でも同じヘッダーが付く。
  test('画面の応答に CSP などのヘッダーが付く', async ({ request }) => {
    for (const path of ['/', '/login']) {
      const res = await request.get(path)
      const headers = res.headers()
      expect(headers['content-security-policy']).toContain("script-src 'self'")
      expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
      expect(headers['x-content-type-options']).toBe('nosniff')
      expect(headers['x-frame-options']).toBe('DENY')
      expect(headers['strict-transport-security']).toBe('max-age=63072000')
    }
  })

  // 守るもの: API の応答（JSON と画像）は、ブラウザに HTML として解釈させない。
  test('API の応答にもヘッダーが付く', async ({ request }) => {
    const res = await request.get('/api/auth/me')
    const headers = res.headers()
    expect(headers['content-security-policy']).toContain("default-src 'none'")
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['x-frame-options']).toBe('DENY')
    expect(headers['strict-transport-security']).toBe('max-age=63072000')
  })

  // 守るもの: CSP が画面の動作を止めていない。画面を読み込み、投稿し（トースト）、絵文字ピッカーを開いても違反が出ない。
  test('画面を一通り使っても CSP の違反が出ない', async ({ page }) => {
    const messages: string[] = []
    page.on('console', (message) => messages.push(message.text()))
    await signUp(page.request)
    await page.goto('/')
    await page.getByRole('textbox').first().fill('CSP の確認')
    await page.getByRole('button', { name: 'ポストする' }).click()
    await expect(page.getByText('CSP の確認').first()).toBeVisible()
    await page.getByRole('button', { name: '絵文字を追加' }).click()
    await expect(page.locator('.EmojiPickerReact')).toBeVisible()
    expect(messages.filter((text) => text.includes('Content Security Policy'))).toStrictEqual([])
  })
})
