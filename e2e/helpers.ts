import { type APIRequestContext, type Browser, expect, type Page } from '@playwright/test'
import { Secret, TOTP } from 'otpauth'

/**
 * E2E のテストで共通に使う準備の関数。
 *
 * ユーザーの作成は API を直接呼んで速く済ませ、画面の操作は確かめたい流れだけにする。
 */

const USERNAME_RE = /^[a-zA-Z0-9_]{1,15}$/u

let sequence = 0

/** 毎回ちがうテスト用ユーザーを作る（同じテストで複数作っても重ならないよう連番を足す） */
export function makeTestUser(fullName = 'E2E Test User') {
  sequence += 1
  const username = `e2e${Date.now().toString(36)}${sequence}`
  if (!USERNAME_RE.test(username))
    throw new Error(`生成したユーザー名が契約に違反しています: ${username}`)
  return { username, fullName, email: `${username}@e2e.test`, password: 'passw0rd' }
}

/**
 * テスト用の IP アドレス（198.18.0.0/16）をランダムに作る。レート制限は IP アドレスごとに 60 秒数えるので、
 * 固定の IP アドレスだと、失敗したテストの再実行や並列のワーカーで上限に当たる。
 */
export function makeTestIp() {
  const [high = 0, low = 0] = crypto.getRandomValues(new Uint8Array(2))
  return `198.18.${high}.${low}`
}

/** 秘密の値から、認証アプリと同じ 6 桁のコードを作る。offsetSteps は 30 秒の区切りをいくつ先にするか */
export function makeTotpCode(secret: string, offsetSteps = 0) {
  return new TOTP({ secret: Secret.fromBase32(secret) }).generate({
    timestamp: Date.now() + offsetSteps * 30_000,
  })
}

/** JSON の応答から、文字列のプロパティを取り出す（形が違えばテストを失敗させる） */
async function readString(res: { json: () => Promise<unknown> }, key: string) {
  const body: unknown = await res.json()
  const value: unknown =
    typeof body === 'object' && body !== null ? Reflect.get(body, key) : undefined
  expect(typeof value, key).toBe('string')
  return String(value)
}

/**
 * API を直接叩いてテスト用ユーザーを作り、2 段階認証の設定まで済ませる（UI を通さない前準備）。
 * 設定が終わった時点でログイン済みになり、`request` に Cookie が入る。
 * アカウント作成は IP アドレスごとに 60 秒に 5 回までなので、ユーザーごとにランダムなテスト用 IP（makeTestIp）から作る。
 *
 * 返すユーザーには、2 段階認証の秘密の値と、リカバリーコードが入る。同じ 6 桁のコードは 2 回使えないので、
 * ヘルパーでのログインにはリカバリーコードを使う（1 回ごとに減る）。
 */
export async function signUp(request: APIRequestContext, fullName?: string, username?: string) {
  const base = makeTestUser(fullName)
  const user = { ...base, username: username ?? base.username }
  const res = await request.post('/api/auth/signup', {
    headers: { 'CF-Connecting-IP': makeTestIp() },
    data: user,
  })
  expect(res.status(), await res.text()).toBe(201)
  const setup = await request.post('/api/auth/totp/setup')
  expect(setup.status(), await setup.text()).toBe(200)
  const totpSecret = await readString(setup, 'secret')
  const confirm = await request.post('/api/auth/totp/confirm', {
    data: { code: makeTotpCode(totpSecret) },
  })
  expect(confirm.status(), await confirm.text()).toBe(200)
  const body: unknown = await confirm.json()
  const codes: unknown =
    typeof body === 'object' && body !== null ? Reflect.get(body, 'recoveryCodes') : []
  expect(Array.isArray(codes)).toBe(true)
  const recoveryCodes = (Array.isArray(codes) ? codes : []).map(String)
  return { ...user, totpSecret, recoveryCodes }
}

/** signUp で作ったユーザー */
export type TestUser = Awaited<ReturnType<typeof signUp>>

/** まだ使っていないリカバリーコードを 1 つ取り出す */
export function nextRecoveryCode(user: TestUser) {
  const code = user.recoveryCodes.shift()
  if (code === undefined) throw new Error('リカバリーコードを使い切りました')
  return code
}

/** API でログインする（パスワード → 2 段階目はリカバリーコード）。`request` に Cookie が入る */
export async function logInViaApi(request: APIRequestContext, user: TestUser) {
  const login = await request.post('/api/auth/login', {
    data: { username: user.username, password: user.password },
  })
  expect(login.status(), await login.text()).toBe(200)
  const verify = await request.post('/api/auth/totp/verify', {
    data: { code: nextRecoveryCode(user) },
  })
  expect(verify.status(), await verify.text()).toBe(200)
}

/** ログイン画面のフォームでパスワードを送るだけ（その先の確認は呼び出し側。ログインに失敗する場合のテストに使う） */
export async function submitLoginForm(page: Page, user: { username: string; password: string }) {
  await page.goto('/login')
  await page.getByLabel('ユーザー名', { exact: true }).fill(user.username)
  await page.getByLabel('パスワード', { exact: true }).fill(user.password)
  await page.getByRole('button', { name: 'ログイン', exact: true }).click()
}

/** 画面からログインする（パスワード → 2 段階目の画面でリカバリーコード）。ホームへの遷移の確認は呼び出し側 */
export async function logInViaForm(page: Page, user: TestUser) {
  await submitLoginForm(page, user)
  await expect(page).toHaveURL(/\/two-factor\/verify$/u)
  await page.getByLabel('コード', { exact: true }).fill(nextRecoveryCode(user))
  await page.getByRole('button', { name: 'ログイン', exact: true }).click()
}

/**
 * 新しいブラウザのコンテキスト（Cookie の入れ物）を作り、そこでユーザーを新規登録する（2 段階認証の設定まで）。
 * `context.request` はそのコンテキストと Cookie を共有するので、返す `page` はすでにログイン済み。
 * 複数のユーザーが登場するテスト（フォロー、ほかの人からの見え方など）で、1 人ずつ作るのに使う。
 * 使い終わったら `context.close()` で閉じる。
 */
export async function newLoggedInUser(browser: Browser, fullName: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const user = await signUp(context.request, fullName)
  return { context, page, user }
}

/** API で投稿を 1 件作り、その ID を返す（画面の操作を確かめたいテスト以外の、前準備に使う） */
export async function createPostViaApi(request: APIRequestContext, text: string) {
  const res = await request.post('/api/posts', { multipart: { text } })
  expect(res.status(), await res.text()).toBe(201)
  const post: unknown = await res.json()
  if (typeof post !== 'object' || post === null || !('id' in post) || typeof post.id !== 'string') {
    throw new Error('投稿の作成のレスポンスに id がありません')
  }
  return post.id
}

/** 1×1 の PNG（画像付きの投稿に使う） */
export const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
