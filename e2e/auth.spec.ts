import { expect, type Page, test } from '@playwright/test'

import {
  createPostViaApi,
  logInViaForm,
  makeTestIp,
  makeTestUser,
  makeTotpCode,
  nextRecoveryCode,
  signUp,
  submitLoginForm,
} from './helpers'

async function readAccessCookie(page: Page) {
  const cookies = await page.context().cookies()
  return cookies.find((c) => c.name === '__Host-access')
}

/**
 * 認証（新規登録・ログイン・ログアウト）の E2E。
 *
 * ログインの状態は HttpOnly の Cookie と、ルートの認証のゲート（`_authenticated` の beforeLoad）で
 * 決まる。画面の遷移・Cookie の属性・サーバーの検証がそろって初めて正しく動くので、ブラウザで確かめる。
 */
test.describe('認証（サインアップ / ログイン / ログアウト）', () => {
  test('未ログインで保護されたページを開くと /login にリダイレクトされる', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/u)
    await expect(page.getByLabel('ユーザー名', { exact: true })).toBeVisible()
  })

  // 守るもの: 開こうとしていた画面を覚えておき、ログイン（2 段階目まで）が終わったらそこに戻す。
  test('未ログインで開いた画面に、ログインが終わると戻る', async ({ page, request }) => {
    const user = await signUp(request)
    await page.goto('/notifications')
    await expect(page).toHaveURL(/\/login\?redirect=%2Fnotifications$/u)
    await page.getByLabel('ユーザー名', { exact: true }).fill(user.username)
    await page.getByLabel('パスワード', { exact: true }).fill(user.password)
    await page.getByRole('button', { name: 'ログイン', exact: true }).click()
    await expect(page).toHaveURL(/\/two-factor\/verify\?redirect=%2Fnotifications$/u)
    await page.getByLabel('コード', { exact: true }).fill(nextRecoveryCode(user))
    await page.getByRole('button', { name: 'ログイン', exact: true }).click()
    await expect(page).toHaveURL(/\/notifications$/u)
  })

  // 守るもの: 戻り先に外部サイトを入れられないこと（オープンリダイレクト）。自サイト内のパスでなければホームに戻す。
  test('戻り先が外部サイトなら、ログイン後はホームに移る', async ({ page, request }) => {
    const user = await signUp(request)
    await page.goto('/login?redirect=//example.com')
    await page.getByLabel('ユーザー名', { exact: true }).fill(user.username)
    await page.getByLabel('パスワード', { exact: true }).fill(user.password)
    await page.getByRole('button', { name: 'ログイン', exact: true }).click()
    await expect(page).toHaveURL(/\/two-factor\/verify$/u)
    await page.getByLabel('コード', { exact: true }).fill(nextRecoveryCode(user))
    await page.getByRole('button', { name: 'ログイン', exact: true }).click()
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/')
  })

  // 守るもの: どのルートにも当たらない URL では、専用の表示とホームへのリンクを出す。
  test('存在しない URL を開くと「ページが見つかりません」を表示する', async ({ page }) => {
    await page.goto('/no/such/page')
    await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'ホームへ' })).toBeVisible()
  })

  // 守るもの: 2 段階認証は必須。アカウントを作ったら設定の画面に移り、認証アプリのコードを確かめて
  // 初めてログインになる。リカバリーコードはこのときに 1 回だけ見せる。
  test('サインアップフォームからアカウントを作成し、2 段階認証を設定するとホームに遷移する', async ({
    page,
  }) => {
    const user = makeTestUser()
    await page.goto('/signup')
    await page.getByLabel('メールアドレス', { exact: true }).fill(user.email)
    await page.getByLabel('ユーザー名', { exact: true }).fill(user.username)
    await page.getByLabel('表示名', { exact: true }).fill(user.fullName)
    await page.getByLabel('パスワード', { exact: true }).fill(user.password)
    await page.getByRole('button', { name: 'アカウントを作成', exact: true }).click()

    await expect(page.getByText('アカウントを作成しました')).toBeVisible()
    await expect(page).toHaveURL(/\/two-factor\/setup$/u)
    await expect(
      page.getByRole('img', { name: '認証アプリに読み取らせる QR コード' }),
    ).toBeVisible()
    const secret = await page.getByLabel('セットアップキー').innerText()
    await page.getByLabel('認証アプリに表示された 6 桁のコード').fill(makeTotpCode(secret))
    await page.getByRole('button', { name: '確認する' }).click()

    await expect(page.getByRole('heading', { name: 'リカバリーコード' })).toBeVisible()
    await expect(page.getByRole('listitem')).toHaveCount(10)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'ダウンロード' }).click(),
    ])
    expect(download.suggestedFilename()).toBe('recovery-codes.txt')
    await page.getByRole('button', { name: '続ける' }).click()
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
  })

  test('正しい認証情報でログインするとホームに遷移しアクセストークンの Cookie が発行される', async ({
    page,
    request,
  }) => {
    const user = await signUp(request)
    await logInViaForm(page, user)

    await expect(page).not.toHaveURL(/\/login$/u)
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()

    const access = await readAccessCookie(page)
    expect(access).toBeDefined()
    expect(access?.httpOnly).toBe(true)
    expect(access?.secure).toBe(true)
    expect(access?.sameSite).toBe('Strict')
  })

  test('ログイン後にポストするとタイムラインに表示される', async ({ page, request }) => {
    const user = await signUp(request)
    await logInViaForm(page, user)

    const text = `E2E のテストポスト ${Date.now()}`
    await page.getByLabel('ポストの本文').fill(text)
    await page.getByRole('button', { name: 'ポストする' }).click()

    await expect(page.getByText('ポストしました', { exact: true })).toBeVisible()
    await expect(page.getByText(text)).toBeVisible()
  })

  test('ログアウトすると /login に戻り、Cookie が消え、保護されたページに入れなくなる', async ({
    page,
    request,
  }) => {
    const user = await signUp(request)
    await logInViaForm(page, user)
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()

    await page.getByRole('button', { name: 'ログアウト' }).click()
    await expect(page).toHaveURL(/\/login$/u)
    expect(await readAccessCookie(page)).toBeUndefined()

    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/u)
  })

  test('誤った認証情報ではエラーが表示され、ログイン画面に留まる', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/u)
    await page.getByLabel('ユーザー名', { exact: true }).fill('nope_nobody')
    await page.getByLabel('パスワード', { exact: true }).fill('wrongpassword')
    await page.getByRole('button', { name: 'ログイン', exact: true }).click()

    await expect(page.getByText('ユーザー名またはパスワードが正しくありません')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/u)
  })

  // 守るもの: ユーザー名の一意制約から 409、画面のメッセージまでの流れ。
  // サーバーは重複を事前に確かめて 409 を返し、フォームはそれを「使われています」の文言で出す。
  test('使われているユーザー名では登録できず、そのことがフォームに表示される', async ({
    page,
    request,
  }) => {
    const existing = await signUp(request)
    await page.goto('/signup')
    await page.getByLabel('メールアドレス', { exact: true }).fill(`other-${existing.email}`)
    await page.getByLabel('ユーザー名', { exact: true }).fill(existing.username)
    await page.getByLabel('表示名', { exact: true }).fill('Someone Else')
    await page.getByLabel('パスワード', { exact: true }).fill('passw0rd')
    await page.getByRole('button', { name: 'アカウントを作成', exact: true }).click()

    await expect(
      page.getByText('そのユーザー名またはメールアドレスは既に使われています'),
    ).toBeVisible()
    await expect(page).toHaveURL(/\/signup$/u)
  })

  // 守るもの: ユーザー名は大文字・小文字を区別せずに一意（X と同じ）。alice がいれば Alice は
  // 登録できない（なりすましを防ぐ）。表記は登録したまま残し、ログインとプロフィールは大文字でも小文字でも開ける。
  test('ユーザー名は大文字・小文字を区別せず、表記は登録したまま残る', async ({
    page,
    request,
  }) => {
    const mixed = `Case${Date.now().toString(36)}`.slice(0, 15)
    const user = await signUp(request, 'Case User', mixed)

    const lower = await request.post('/api/auth/signup', {
      headers: { 'CF-Connecting-IP': makeTestIp() },
      data: { ...makeTestUser(), username: mixed.toLowerCase() },
    })
    expect(lower.status()).toBe(409)

    await logInViaForm(page, { ...user, username: mixed.toUpperCase() })
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
    await page.goto(`/profile/${user.username}`)
    await expect(page.getByText(`@${mixed}`, { exact: true }).first()).toBeVisible()
  })

  // 守るもの: ログインの失敗の伝え方。「パスワードが違う」と言えるのは 401 のときだけ。
  // サーバーの障害で同じ文言を出すと、正しいパスワードを何度も打ち直させてしまう。
  test('ログインがサーバーの障害で失敗したときは、パスワードの誤りとは伝えない', async ({
    page,
    request,
  }) => {
    const user = await signUp(request)
    await page.route('**/api/auth/login', (route) => route.fulfill({ status: 503 }))
    await submitLoginForm(page, user)
    await expect(
      page.getByText('ログインできませんでした。時間をおいて再度お試しください'),
    ).toBeVisible()
    await expect(page.getByText('ユーザー名またはパスワードが正しくありません')).toBeHidden()
  })

  // 守るもの: ログインの総当たりの防止。同じ IP アドレスとユーザー名で 60 秒に 10 回を超えると 429 になり、
  // 正しいパスワードでも通らない。画面では「試行が多すぎる」と伝え、パスワードの誤りとは言わない。
  test('ログインを 10 回失敗すると、しばらくログインできなくなる', async ({ page, request }) => {
    const user = await signUp(request)
    for (let attempt = 0; attempt < 10; attempt++) {
      const res = await request.post('/api/auth/login', {
        data: { username: user.username, password: 'wrong-password' },
      })
      expect(res.status()).toBe(401)
    }
    const limited = await request.post('/api/auth/login', {
      data: { username: user.username, password: user.password },
    })
    expect(limited.status()).toBe(429)
    expect(limited.headers()['retry-after']).toBe('60')

    await submitLoginForm(page, user)
    await expect(
      page.getByText('ログインの試行が多すぎます。しばらく待ってから再度お試しください'),
    ).toBeVisible()
  })

  // 守るもの: パスワードスプレーの防止。IP アドレスごとの上限（60 秒に 100 回）は、どのアカウントを試したかに
  // 関係なく数えるので、1 つの IP アドレスから試しすぎると、別のアカウントでもログインできなくなる。
  // 100 回は存在しない 1 人のユーザー名に送る（アカウントごとの上限が先に効くので、重い bcrypt は 10 回で済む）。
  // テストでは CF-Connecting-IP を自分で付けて、ほかのテストと別の IP アドレスにする（本番では Cloudflare が上書きする）。
  test('1 つの IP アドレスからログインを 100 回試すと、別のアカウントでもログインできなくなる', async ({
    request,
  }) => {
    const user = await signUp(request)
    // 上限は時計の 60 秒の区切りごとに数え直すので、100 回の途中で区切りをまたぐと上限に届かない。
    // そのときは、新しい IP アドレスでやり直す（続けて 2 回またぐことはない）。
    await expect(async () => {
      const headers = { 'CF-Connecting-IP': makeTestIp() }
      const sprayed = `spray${Date.now().toString(36)}`
      const spray = () =>
        request.post('/api/auth/login', {
          headers,
          data: { username: sprayed, password: 'wrong-password' },
        })
      await Promise.all(Array.from({ length: 100 }, spray))
      const limited = await request.post('/api/auth/login', {
        headers,
        data: { username: user.username, password: user.password },
      })
      expect(limited.status()).toBe(429)
    }).toPass({ timeout: 60_000 })
    // 別の IP アドレスからなら、同じアカウントでログインできる
    const other = await request.post('/api/auth/login', {
      headers: { 'CF-Connecting-IP': makeTestIp() },
      data: { username: user.username, password: user.password },
    })
    expect(other.status()).toBe(200)
  })

  // 守るもの: アカウントの大量作成の防止。同じ IP アドレスから 60 秒に 5 回を超えると 429 になる。
  // 画面では「作成が多すぎる」と伝える。
  test('同じ IP アドレスからアカウントを 6 個作ろうとすると、6 個目は作れない', async ({
    page,
    request,
  }) => {
    const headers = { 'CF-Connecting-IP': makeTestIp() }
    for (let i = 0; i < 5; i++) {
      const res = await request.post('/api/auth/signup', { headers, data: makeTestUser() })
      expect(res.status()).toBe(201)
    }
    const limited = await request.post('/api/auth/signup', { headers, data: makeTestUser() })
    expect(limited.status()).toBe(429)
    expect(limited.headers()['retry-after']).toBe('60')

    const user = makeTestUser()
    await page.route('**/api/auth/signup', (route) =>
      route.continue({ headers: { ...route.request().headers(), ...headers } }),
    )
    await page.goto('/signup')
    await page.getByLabel('メールアドレス', { exact: true }).fill(user.email)
    await page.getByLabel('ユーザー名', { exact: true }).fill(user.username)
    await page.getByLabel('表示名', { exact: true }).fill(user.fullName)
    await page.getByLabel('パスワード', { exact: true }).fill(user.password)
    await page.getByRole('button', { name: 'アカウントを作成', exact: true }).click()
    await expect(
      page.getByText('アカウントの作成が多すぎます。しばらく待ってから再度お試しください'),
    ).toBeVisible()
  })

  // 守るもの: 画面ごとのタイトル。画面を移るとタイトルが変わり、スクリーンリーダーがどの画面に来たかを読み上げる。
  test('画面を移ると、ページのタイトルが変わる', async ({ page }) => {
    await page.goto('/login')
    await expect(page).toHaveTitle('ログイン / X クローン')
    const user = await signUp(page.request, 'Title User')
    await page.goto('/')
    await expect(page).toHaveTitle('ホーム / X クローン')
    await page.getByRole('link', { name: '通知', exact: true }).first().click()
    await expect(page).toHaveTitle('通知 / X クローン')
    await page.getByRole('link', { name: 'プロフィール', exact: true }).first().click()
    await expect(page).toHaveTitle(`Title User（@${user.username}） / X クローン`)
  })

  // 守るもの: 認証のゲートと JWT の署名の検証。Cookie があっても、正しく署名されていない
  // （改ざん・別の鍵・形が違う）なら未ログインとして扱い、ログイン画面に移す。
  test('不正な JWT の Cookie ではログイン画面に移される', async ({ page }) => {
    await page.context().addCookies([
      {
        name: '__Host-access',
        value: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalid-signature',
        // __Host- の Cookie は Secure が必須なので https として入れる（Chrome は localhost の http にも送る）
        url: 'https://localhost:3000',
        httpOnly: true,
        secure: true,
        sameSite: 'Strict',
      },
    ])
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/u)
  })
})

// 守るもの: JSON として読めない本文は、クライアントの誤りとして 422 を返す。
// 500 はサーバーのバグや設定ミスのときだけに使う（エラーの方針）。
test.describe('読めない本文', () => {
  test('JSON として読めない本文でログインすると、500 ではなく 422 が返る', async ({ request }) => {
    const res = await request.post('/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      data: Buffer.from('{"username":'),
    })
    expect(res.status()).toBe(422)
    expect(res.headers()['content-type']).toContain('application/problem+json')
    expect(await res.json()).toMatchObject({ type: '/problems/validation-failed', status: 422 })
  })
})

// 守るもの: 使っている途中でセッションが切れたときの扱い。401 を受けたら、画面を移るのを待たずに
// ログイン画面に移す。401 は何度送っても同じなので再試行しない（再試行すると約 7 秒待たされる）。
// 逆に、サーバーの障害（5xx）はログインの状態と関係がないので、ログイン画面に移さない。
test.describe('セッション切れ', () => {
  test('投稿しようとして 401 になると、ログイン画面に移る', async ({ page }) => {
    await signUp(page.request)
    await page.goto('/')
    await page.getByLabel('ポストの本文').fill('送れないポスト')
    await page.context().clearCookies()
    await page.getByRole('button', { name: 'ポストする' }).click()
    await expect(page).toHaveURL(/\/login$/u)
  })

  test('まだ開いていないタブを開いて 401 になると、待たされずにログイン画面に移る', async ({
    page,
  }) => {
    await signUp(page.request)
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'おすすめ', pressed: true })).toBeVisible()
    await page.context().clearCookies()
    await page.getByRole('button', { name: 'フォロー中' }).click()
    // 再試行していれば約 7 秒かかり、この待ち時間（2 秒）を超える
    await expect(page).toHaveURL(/\/login$/u, { timeout: 2000 })
  })

  test('ログインの確認が 5xx になっても、ログイン画面に移さず Cookie も消さない', async ({
    page,
  }) => {
    const user = await signUp(page.request)
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'ログアウト' })).toBeVisible()
    await page.route('**/api/auth/me', (route) => route.fulfill({ status: 503 }))
    await page.getByRole('link', { name: 'プロフィール', exact: true }).first().click()
    // 移る途中の URL で通ってしまわないように、先にエラーの表示を待つ
    await expect(page.getByRole('alert')).toContainText('読み込みに失敗しました')
    await expect(page).toHaveURL(new RegExp(`/profile/${user.username}$`, 'u'))
    expect(await readAccessCookie(page)).toBeDefined()

    await page.unroute('**/api/auth/me')
    await page.getByRole('button', { name: 'もう一度読み込む' }).click()
    await expect(page.getByRole('button', { name: 'プロフィールを編集' })).toBeVisible()
  })
})

// 守るもの: スマートフォンの幅（375px）でも、ログアウトでき、サイドバーのリンクに名前がある。
// 狭い画面ではサイドバーがアイコンだけになるが、ボタンを隠したり、読み上げ用の名前まで消したりしない。
test.describe('狭い画面', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('ログアウトでき、サイドバーのリンクに名前がある', async ({ page, request }) => {
    const user = await signUp(request)
    await logInViaForm(page, user)

    for (const name of ['ホーム', '通知', 'プロフィール']) {
      await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible()
    }

    await page.getByRole('button', { name: 'ログアウト' }).click()
    await expect(page).toHaveURL(/\/login$/u)
    expect(await readAccessCookie(page)).toBeUndefined()
  })

  // 守るもの: 横にはみ出さないこと。長い表示名や、切れ目のない長い URL のポストがあっても、
  // ページが画面の幅より広がらない（広がると、横にスクロールして画面がずれる）。
  test('長い表示名や URL があっても、ページが横にはみ出さない', async ({ page }) => {
    const user = await signUp(page.request, 'とても長い表示名のユーザーです本当に長い')
    await createPostViaApi(page.request, `https://example.com/${'a'.repeat(120)}`)
    for (const path of ['/', `/profile/${user.username}`]) {
      await page.goto(path)
      await expect(page.getByText(/example\.com\/a+/u).first()).toBeVisible()
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(scrollWidth, path).toBeLessThanOrEqual(clientWidth)
    }
  })
})
