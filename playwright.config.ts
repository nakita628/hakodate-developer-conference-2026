import { defineConfig } from '@playwright/test'

const PORT = 3000
const baseURL = `http://localhost:${PORT}`
// cloudflare.config.ts の DB と同じローカル用の ID
const D1_ID = '00000000-0000-4000-8000-000000000000'

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  // ログインは bcrypt を通すので、起動直後やマシンが混んでいるときは 5 秒（既定）を超えることがある
  expect: { timeout: 10_000 },
  // API を直接呼ぶリクエスト（page.request など）はブラウザと違い Origin を付けないので、csrf ミドルウェアに 403 にされる
  use: { baseURL, extraHTTPHeaders: { Origin: baseURL } },
  webServer: {
    command: [
      'rm -rf .cloudflare/e2e-state',
      'pnpm generate',
      'vp build',
      // vite.config.ts は `--mode e2e` のとき D1 / R2 の保存先を .cloudflare/e2e-state にする
      `cf d1 migrations apply ${D1_ID} --local --persist-to .cloudflare/e2e-state --dir drizzle --pattern 'drizzle/*/migration.sql'`,
      // シークレットはプロセスの環境変数からも読まれるので、.env がない CI でも起動できる
      `JWT_SECRET=e2e-insecure-secret-not-for-production TOTP_ENCRYPTION_KEY=ZTJlLWluc2VjdXJlLWtleS1ub3QtZm9yLXByb2R1Y3Q= vp preview --mode e2e --port ${PORT}`,
    ].join(' && '),
    url: baseURL,
    reuseExistingServer: (process.env.CI ?? '') === '',
    timeout: 120_000,
  },
})
