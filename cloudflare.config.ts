import 'dotenv/config'
import { bindings, defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'x',
    compatibilityDate: '2026-06-18',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'src/index.ts',
    assets: {
      // クライアントのルーティングは TanStack Router が持つので、見つからないパスは index.html を返す
      notFoundHandling: 'single-page-application',
      // API は静的アセットより先に Worker に渡す
      runWorkerFirst: ['/api/*'],
    },
    env: {
      // マイグレーションは drizzle-kit が `drizzle/<timestamp>_<name>/migration.sql` に出力し、
      // ローカルへは `pnpm local:migrate`（`cf d1 migrations apply --local`）で適用する
      DB: bindings.d1({
        name: 'x',
        // `pnpm run deploy`（CF_DEPLOY=1）のビルドのときだけ .env の本番の D1 の ID を使い、それ以外（dev・local:migrate・E2E）は
        // ローカル用のダミーの ID にする（全部 0 は `cf` が D1 の ID として受け付けないので、UUID v4 の形にしている）。ビルドしたときの ID を `cf deploy --prebuilt` が使う
        id:
          process.env.CF_DEPLOY === '1'
            ? (process.env.CLOUDFLARE_DATABASE_ID ?? '')
            : '00000000-0000-4000-8000-000000000000',
      }),
      MEDIA: bindings.r2({
        name: 'x-media',
      }),
      // セッション JWT の署名鍵。ローカルでは `.env`、本番では Cloudflare のシークレット
      JWT_SECRET: bindings.secret(),
      // 2 段階認証の秘密の値を暗号化する鍵。置き場所は JWT_SECRET と同じ
      TOTP_ENCRYPTION_KEY: bindings.secret(),
      // レート制限。namespace はアカウントの中で一意の数字。period は 10 か 60（秒）しか選べない
      LOGIN_RATE_LIMITER: bindings.rateLimit({
        namespace: '1',
        simple: { limit: 10, period: 60 },
      }),
      LINK_PREVIEW_RATE_LIMITER: bindings.rateLimit({
        namespace: '2',
        simple: { limit: 30, period: 60 },
      }),
      LOGIN_IP_RATE_LIMITER: bindings.rateLimit({
        namespace: '3',
        simple: { limit: 100, period: 60 },
      }),
      SIGNUP_RATE_LIMITER: bindings.rateLimit({
        namespace: '4',
        simple: { limit: 5, period: 60 },
      }),
      TOTP_RATE_LIMITER: bindings.rateLimit({
        namespace: '5',
        simple: { limit: 10, period: 60 },
      }),
    },
  },
})
