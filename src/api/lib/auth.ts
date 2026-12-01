import { z } from '@hono/zod-openapi'

const AuthUserIdSchema = z
  .string()
  .brand<'UserId'>()
  .meta({ description: '認証済みユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' })

type AuthUserId = z.infer<typeof AuthUserIdSchema>

const AuthDeviceIdSchema = z
  .string()
  .brand<'DeviceId'>()
  .meta({ description: 'この端末の ID（端末の系列 ID）。', example: 'rf9a2b3c4d5e6f7g8h9i0j1k' })

type AuthDeviceId = z.infer<typeof AuthDeviceIdSchema>

const AuthClientIpSchema = z
  .string()
  .brand<'ClientIp'>()
  .meta({ description: 'リクエストの送り元の IP アドレス。', example: '203.0.113.1' })

type AuthClientIp = z.infer<typeof AuthClientIpSchema>

const AuthUserAgentSchema = z.string().brand<'UserAgent'>().nullable().meta({
  description: 'ブラウザ（User-Agent）。ない・長すぎるときは null。',
  example: 'Mozilla/5.0',
})

type AuthUserAgent = z.infer<typeof AuthUserAgentSchema>

/**
 * API の Hono アプリとミドルウェアに渡す型パラメータ（`new OpenAPIHono<Env>()` / `createMiddleware<Env>`）。
 *
 * auth ミドルウェアが JWT を検証して `c.set('user', { id, deviceId })` するので、handler では
 * `c.var.user.id` で認証済みユーザーの ID（`UserId` の brand 付き）を取り出せる。
 * 送り元の IP アドレスとブラウザは clientInfo ミドルウェアが `c.var.clientIp` / `c.var.userAgent` に入れる。
 *
 * どの値にも brand を付ける。usecase の入力も同じ brand を求めるので、ミドルウェアが確かめた値しか渡せず、
 * 取り違え（deviceId に userId、userAgent に clientIp など）は型エラーになる。
 */
export type Env = {
  Variables: {
    /** auth ミドルウェアが入れる、認証済みユーザー。deviceId は、この端末の ID（アクセストークンの fam）。 */
    user: { id: AuthUserId; deviceId: AuthDeviceId }
    /**
     * auth ミドルウェアが 2 段階認証の 3 つのパス（setup / confirm / verify）でだけ入れる、パスワードを確かめたユーザー。
     * まだログインはしていない（`user` は入らない）。
     */
    mfaUser: { id: AuthUserId }
    /** clientInfo ミドルウェアが入れる、リクエストの送り元の IP アドレス（レート制限のキーと、端末の記録に使う）。 */
    clientIp: AuthClientIp
    /** clientInfo ミドルウェアが入れる、ブラウザ（User-Agent）。端末の記録に残す。ない・長すぎるときは null。 */
    userAgent: AuthUserAgent
  }
}
