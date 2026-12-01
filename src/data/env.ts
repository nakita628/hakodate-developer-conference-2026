import { env as cloudflareEnv } from 'cloudflare:workers'
import * as z from 'zod'

const EnvSchema = z
  .object({
    JWT_SECRET: z.string().min(32, 'JWT_SECRET は 32 文字以上にしてください').meta({
      description: '`JWT_SECRET` バインディング。リクエストではなく環境から読み込む。',
      example: '2f8ac1d0e6b74d5f9a1c3e7b8d0a2c4e6f8b1d3a',
    }),
    TOTP_ENCRYPTION_KEY: z
      .string()
      .regex(
        /^[A-Za-z0-9+/]{43}=$/u,
        'TOTP_ENCRYPTION_KEY は 32 バイトを base64 にした値にしてください（openssl rand -base64 32）',
      )
      .meta({
        description:
          '2 段階認証の秘密の値を暗号化する鍵（AES-256-GCM）。32 バイトを base64 にした値。',
        example: 'q5FvZ0m3Yt1sL8kN2pR7wX4cB6dE9gH0jK1lM2nO3pQ=',
      }),
  })
  .readonly()
  .meta({
    title: 'Worker environment',
    description:
      'この Worker が必要とする環境変数。モジュール読み込み時に 1 度だけ parse するので、シークレットの欠落や長さ不足はリクエスト時ではなく起動時の失敗になる。',
  })

const result = EnvSchema.safeParse(cloudflareEnv)

if (!result.success) {
  throw new Error(`環境変数が不正です: ${result.error.message}`)
}

export const env = result.data
