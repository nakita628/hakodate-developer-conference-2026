import { env } from 'cloudflare:workers'
import { Effect } from 'effect'
import * as z from 'zod'

const ReadRateLimitInput = z
  .object({
    limiter: z.enum(['login', 'loginIp', 'signup', 'totp', 'linkPreview']).meta({
      description:
        '使うレート制限（cloudflare.config.ts）。60 秒あたり login は 10 回、loginIp は 100 回、signup は 5 回、totp は 10 回、linkPreview は 30 回。',
      example: 'login',
    }),
    key: z.string().meta({
      description: '数える単位。同じキーの呼び出しだけを合わせて数える。',
      example: '203.0.113.1:alice',
    }),
  })
  .readonly()
  .meta({
    description: 'レート制限の残りを確かめる入力',
    example: { limiter: 'login', key: '203.0.113.1:alice' },
  })

/**
 * Cloudflare の Rate Limiting binding で、このキーの呼び出しを 1 回数え、まだ上限に達していないかを返す。
 * D1 にも R2 にも触れないので、ER 図の代わりに処理の流れを図にする。
 *
 * ```mermaid
 * flowchart LR
 *   K[limiter + key] --> L[limiter に対応する binding の limit]
 *   L -->|上限以内| T[true]
 *   L -->|上限超え| F[false]
 * ```
 *
 * binding の呼び出しは Cloudflare の中で回数を数えるだけで、設定が正しければ失敗しない。失敗したら
 * 設定ミスなので、名前を付けずに Effect.promise で包む（app.onError が 500 を返してログに残す）。
 *
 * @param input.limiter - 使うレート制限（login / loginIp / signup / totp / linkPreview）
 * @param input.key - 数える単位
 * @returns 上限以内なら true、超えていれば false を返す Effect
 */
export function readRateLimit(input: z.infer<typeof ReadRateLimitInput>) {
  const { limiter, key } = input
  const binding = {
    login: env.LOGIN_RATE_LIMITER,
    loginIp: env.LOGIN_IP_RATE_LIMITER,
    signup: env.SIGNUP_RATE_LIMITER,
    totp: env.TOTP_RATE_LIMITER,
    linkPreview: env.LINK_PREVIEW_RATE_LIMITER,
  }[limiter]
  return Effect.promise(async () => {
    const outcome = await binding.limit({ key })
    return outcome.success
  })
}
