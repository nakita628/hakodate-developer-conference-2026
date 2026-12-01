import 'dotenv/config'
import { defineConfig } from 'drizzle-kit'
import * as z from 'zod'

const Credential = z
  .string()
  .min(1)
  .refine((value) => value !== '***', '`.env.example` の `***` のままです')
  .meta({
    description: 'リモート D1 へ接続するための認証情報。`***` のような未設定値は受け付けない。',
    example: '0123456789abcdef0123456789abcdef',
  })

const CloudflareEnv = z
  .object({
    CLOUDFLARE_ACCOUNT_ID: Credential,
    CLOUDFLARE_DATABASE_ID: Credential,
    CLOUDFLARE_API_TOKEN: Credential,
  })
  .readonly()
  .meta({
    description: 'drizzle-kit がリモート D1 に接続するときに使う環境変数。',
    example: {
      CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
      CLOUDFLARE_DATABASE_ID: '00000000-0000-0000-0000-000000000000',
      CLOUDFLARE_API_TOKEN: 'cloudflare-api-token',
    },
  })

const result = CloudflareEnv.safeParse(process.env)

if (!result.success) {
  throw new Error(`環境変数が不正です: ${result.error.message}`)
}

const env = result.data

export default defineConfig({
  out: './drizzle',
  schema: './src/db/schema.ts',
  dialect: 'sqlite',
  driver: 'd1-http',
  dbCredentials: {
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    databaseId: env.CLOUDFLARE_DATABASE_ID,
    token: env.CLOUDFLARE_API_TOKEN,
  },
})
