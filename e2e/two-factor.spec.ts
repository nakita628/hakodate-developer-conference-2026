import { expect, test } from '@playwright/test'
import * as z from 'zod'

import { logInViaForm, makeTestIp, makeTestUser, makeTotpCode, signUp } from './helpers'

/**
 * 2 段階認証（TOTP、必須）の E2E。
 *
 * 6 桁のコードは、ヘルパーと同じく otpauth で秘密の値から作る。
 */
test.describe('2 段階認証', () => {
  // 守るもの: 2 段階認証は必須。パスワードを確かめただけ（2 段階目待ちのトークンだけ）では、
  // 保護された API を使えない。
  test('2 段階認証を設定するまでは、パスワードだけではログインできない', async ({ request }) => {
    const user = makeTestUser()
    const signup = await request.post('/api/auth/signup', {
      headers: { 'CF-Connecting-IP': makeTestIp() },
      data: user,
    })
    expect(signup.status()).toBe(201)
    expect(await signup.json()).toStrictEqual({ step: 'setup' })
    const meAfterSignup = await request.get('/api/auth/me')
    expect(meAfterSignup.status()).toBe(401)

    const login = await request.post('/api/auth/login', {
      data: { username: user.username, password: user.password },
    })
    expect(await login.json()).toStrictEqual({ step: 'setup' })
    const meAfterLogin = await request.get('/api/auth/me')
    expect(meAfterLogin.status()).toBe(401)
  })

  // 守るもの: 6 桁のコードでのログインと、同じコードの再利用の防止（盗み見られたコードを、すぐに使い回させない）。
  test('6 桁のコードでログインでき、同じコードは 2 回使えない', async ({ request }) => {
    const user = await signUp(request)
    // 設定のときに今の区切りのコードを使ったので、次の区切りのコードを使う（± 30 秒のずれは受け付ける）
    const code = makeTotpCode(user.totpSecret, 1)
    const credentials = { data: { username: user.username, password: user.password } }

    const login = await request.post('/api/auth/login', credentials)
    expect(await login.json()).toStrictEqual({ step: 'verify' })
    const first = await request.post('/api/auth/totp/verify', { data: { code } })
    expect(first.status()).toBe(200)

    await request.post('/api/auth/login', credentials)
    const reused = await request.post('/api/auth/totp/verify', { data: { code } })
    expect(reused.status()).toBe(401)
  })

  // 守るもの: リカバリーコードは 1 回だけ使える（使った日時を残し、2 回目は受け付けない）。
  // 80 ビットの乱数（16 文字）で、DB が漏れても総当たりで割り出せない。大文字・小文字とハイフンの有無は問わない。
  test('リカバリーコードは 1 回しか使えない', async ({ request }) => {
    const user = await signUp(request)
    expect(user.recoveryCodes).toHaveLength(10)
    for (const recoveryCode of user.recoveryCodes) {
      expect(recoveryCode).toMatch(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/u)
    }
    const code = String(user.recoveryCodes[0]).toLowerCase().replaceAll('-', '')
    const credentials = { data: { username: user.username, password: user.password } }

    await request.post('/api/auth/login', credentials)
    const first = await request.post('/api/auth/totp/verify', { data: { code } })
    expect(first.status()).toBe(200)

    await request.post('/api/auth/login', credentials)
    const reused = await request.post('/api/auth/totp/verify', { data: { code } })
    expect(reused.status()).toBe(401)
  })

  // 守るもの: リカバリーコードの作り直し。パスワードと 2 段階認証のコードで本人を確かめ、新しいコードを
  // 1 回だけ見せる。前のコードのうち、まだ使っていないものは使えなくなり、新しいコードでログインできる。
  test('リカバリーコードを作り直すと、前のコードは使えず、新しいコードでログインできる', async ({
    page,
    request,
  }) => {
    const user = await signUp(request)
    const oldCode = String(user.recoveryCodes.pop())
    await logInViaForm(page, user)
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
    await page.goto(`/profile/${user.username}`)
    await page.getByRole('button', { name: 'プロフィールを編集' }).click()
    await page.getByRole('button', { name: 'リカバリーコードを作り直す' }).click()
    const dialog = page.getByRole('dialog', { name: 'リカバリーコードを作り直す' })
    await dialog.getByLabel('現在のパスワード', { exact: true }).fill(user.password)
    await dialog
      .getByLabel('2 段階認証のコード', { exact: true })
      .fill(makeTotpCode(user.totpSecret, 1))
    await dialog.getByRole('button', { name: '作り直す', exact: true }).click()

    const items = dialog.getByRole('listitem')
    await expect(items).toHaveCount(10)
    const newCode = await items.first().innerText()
    expect(newCode).toMatch(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/u)

    const credentials = { data: { username: user.username, password: user.password } }
    await request.post('/api/auth/login', credentials)
    const withOld = await request.post('/api/auth/totp/verify', { data: { code: oldCode } })
    expect(withOld.status()).toBe(401)
    await request.post('/api/auth/login', credentials)
    const withNew = await request.post('/api/auth/totp/verify', { data: { code: newCode } })
    expect(withNew.status()).toBe(200)
  })

  // 守るもの: 作り直しにも 2 段階目が要る（パスワードだけでは作り直せない）。
  test('2 段階認証のコードが違うと、リカバリーコードは作り直せない', async ({ request }) => {
    const user = await signUp(request)
    const res = await request.post('/api/auth/totp/recovery-codes', {
      data: { currentPassword: user.password, secondFactorCode: '000000' },
    })
    expect(res.status()).toBe(403)
  })

  // 守るもの: 6 桁のコードの総当たりの防止。1 人のユーザーで 60 秒に 10 回を超えると 429 になる
  // （設定のときの確認も 1 回に数える）。
  test('コードを間違え続けると、しばらく入力できなくなる', async ({ request }) => {
    const user = await signUp(request)
    await request.post('/api/auth/login', {
      data: { username: user.username, password: user.password },
    })
    const statuses = []
    for (let attempt = 0; attempt < 10; attempt++) {
      const res = await request.post('/api/auth/totp/verify', { data: { code: '000000' } })
      statuses.push(res.status())
    }
    expect(statuses[0]).toBe(401)
    expect(statuses.at(-1)).toBe(429)
  })

  // 守るもの: 日数をかけた 6 桁のコードの総当たりの防止。続けて 5 回間違えると、正しい 6 桁のコードも
  // 15 分のあいだ受け付けない（60 秒に 10 回の制限だけでは、1 日に 1 万回以上試せる）。
  // リカバリーコードは受け付けるので、本人は締め出されない。
  test('6 桁のコードを 5 回間違えると、正しい 6 桁も通らず、リカバリーコードは通る', async ({
    request,
  }) => {
    const user = await signUp(request)
    await request.post('/api/auth/login', {
      data: { username: user.username, password: user.password },
    })
    for (let attempt = 0; attempt < 5; attempt++) {
      const wrong = await request.post('/api/auth/totp/verify', { data: { code: '000000' } })
      expect(wrong.status()).toBe(401)
    }
    const locked = await request.post('/api/auth/totp/verify', {
      data: { code: makeTotpCode(user.totpSecret, 1) },
    })
    expect(locked.status()).toBe(429)
    // 待つ時間は、回数の制限の 60 秒ではなく、ロックが解けるまでの残り（15 分）
    expect(Number(locked.headers()['retry-after'])).toBeGreaterThan(60)
    const recovery = await request.post('/api/auth/totp/verify', {
      data: { code: user.recoveryCodes[0] },
    })
    expect(recovery.status()).toBe(200)
  })

  // 守るもの: 2 段階目待ちのトークンは、手順（setup / verify）の合うパスでしか使えない。コードの入力用の
  // トークンで設定をやり直す（秘密の値を作り直す）ことはできず、トークンがなければどのパスも使えない。
  test('2 段階目待ちのトークンは、手順の違うパスでは使えない', async ({ request, browser }) => {
    const user = await signUp(request)
    const login = await request.post('/api/auth/login', {
      data: { username: user.username, password: user.password },
    })
    expect(await login.json()).toStrictEqual({ step: 'verify' })
    const setup = await request.post('/api/auth/totp/setup')
    expect(setup.status()).toBe(401)

    const anonymousContext = await browser.newContext()
    const anonymous = await anonymousContext.request.post('/api/auth/totp/verify', {
      data: { code: '000000' },
    })
    expect(anonymous.status()).toBe(401)
    await anonymousContext.close()
  })

  // 守るもの: 2 段階認証を有効にする前に出した 2 段階目待ちのトークン（setup）は、有効にしたあとは使えない
  // （パスワードの再入力なしで、リカバリーコードを追加で作らせない）。
  test('2 段階認証を有効にしたあとは、設定用のトークンでもう一度有効にできない', async ({
    request,
    browser,
  }) => {
    const user = makeTestUser()
    const signup = await request.post('/api/auth/signup', {
      headers: { 'CF-Connecting-IP': makeTestIp() },
      data: user,
    })
    expect(signup.status()).toBe(201)
    // 有効にする前に、別のブラウザーがパスワードだけで設定用のトークンを受け取っておく
    const staleContext = await browser.newContext()
    const staleLogin = await staleContext.request.post('/api/auth/login', {
      data: { username: user.username, password: user.password },
    })
    expect(await staleLogin.json()).toStrictEqual({ step: 'setup' })

    const setup = await request.post('/api/auth/totp/setup')
    const { secret } = z
      .object({ secret: z.string() })
      .readonly()
      .parse(await setup.json())
    const confirm = await request.post('/api/auth/totp/confirm', {
      data: { code: makeTotpCode(secret) },
    })
    expect(confirm.status()).toBe(200)

    const again = await staleContext.request.post('/api/auth/totp/confirm', {
      data: { code: makeTotpCode(secret, 1) },
    })
    expect(again.status()).toBe(401)
    await staleContext.close()
  })
})
