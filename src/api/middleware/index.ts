import { Effect, Result } from 'effect'
import { getCookie, setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import * as z from 'zod'

import {
  ACCESS_TOKEN_TTL_SEC,
  ACCESS_TOKEN_COOKIE,
  MFA_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_TTL_SEC,
} from '@/api/constants'
import type { Env } from '@/api/lib'
import * as JwtService from '@/api/services'
import * as AuthUseCase from '@/api/usecases'

const ClientIpSchema = z
  .union([z.ipv4(), z.ipv6()])
  .brand<'ClientIp'>()
  .meta({ description: 'リクエストの送り元の IP アドレス。', example: '203.0.113.1' })

const UserAgentSchema = z.string().max(512).brand<'UserAgent'>().nullable().catch(null).meta({
  description: 'ブラウザ（User-Agent）。ない・長すぎるときは null。',
  example: 'Mozilla/5.0',
})

const PUBLIC_API_PATHS = new Set(['/api/auth/signup', '/api/auth/login', '/api/auth/logout'])

const MFA_STEP_BY_PATH = new Map<string, 'setup' | 'verify'>([
  ['/api/auth/totp/setup', 'setup'],
  ['/api/auth/totp/confirm', 'setup'],
  ['/api/auth/totp/verify', 'verify'],
])

/**
 * リクエストの送り元の IP アドレスとブラウザを、`c.var.clientIp` と `c.var.userAgent` に入れる。
 * IP はレート制限のキーに、両方とも端末の記録（refresh_tokens）に使う。
 *
 * IP は Cloudflare が付ける `CF-Connecting-IP` を読む（Cloudflare が上書きするので、利用者は偽れない）。
 * ローカルの実行（miniflare）でも付く。付いていない・IP アドレスの形でないときは 400 にする（IP ごとのレート制限を素通りさせない）。
 * ブラウザは、ない・長すぎる（512 文字を超える）ときは null にする。
 *
 * ```mermaid
 * flowchart LR
 *   A[リクエスト] --> B{CF-Connecting-IP が IP アドレス}
 *   B -->|いいえ| E[400 problem document]
 *   B -->|ある| C[c.set clientIp / userAgent] --> N[next]
 * ```
 */
export const clientInfo = createMiddleware<Env>(async (c, next) => {
  const result = ClientIpSchema.safeParse(c.req.header('CF-Connecting-IP'))
  if (!result.success) {
    return c.json(
      {
        type: '/problems/bad-request',
        title: 'Bad Request',
        status: 400,
        detail: '送り元の IP アドレスが分かりません',
        instance: c.req.path,
      } as const,
      400,
      { 'Content-Type': 'application/problem+json' },
    )
  }
  const userAgent = UserAgentSchema.parse(c.req.header('User-Agent'))
  c.set('clientIp', result.data)
  c.set('userAgent', userAgent)
  await next()
})

/**
 * 認証ゲート。アクセストークンの Cookie を検証し、通ったら `c.var.user`（`{ id, deviceId }`）を設定して次へ進める。
 * 公開パス（signup / login / logout）と `/api/media/*`（画像配信）は検証せずに通す。
 * 2 段階認証の 3 つのパス（setup / confirm / verify）も通す（mfa ミドルウェアが確かめる）。
 * - アクセストークン（15 分）は署名だけで検証し、D1 には触れない。
 * - アクセストークンがない・使えないときは、リフレッシュトークンで両方を出し直し（createRefreshedTokens）、
 *   新しい Cookie を付けてそのまま次へ進める。画面の側は、アクセストークンが切れたことを知らなくてよい。
 * - 保護されたパスのレスポンスには `Cache-Control: no-store` を付ける。
 * - 拒否は 401 の RFC 9457 problem document で返し、「Cookie がない」と「トークンが無効」を区別しない。
 *   リフレッシュの途中で D1 が失敗したときは 503 にする（ログアウトさせない）。
 *
 * ```mermaid
 * flowchart TD
 *   A[リクエスト] --> B{公開パス or 2 段階認証のパス or /api/media/*}
 *   B -->|はい| N[next]
 *   B -->|いいえ| C[Cache-Control: no-store]
 *   C --> D{verifyAccessToken が通る}
 *   D -->|はい| G[c.set user] --> N
 *   D -->|いいえ| R{リフレッシュトークンの Cookie がある}
 *   R -->|ない| E[401 problem document]
 *   R -->|ある| F{createRefreshedTokens}
 *   F -->|InvalidTokenError| E
 *   F -->|DatabaseError| S[503 problem document]
 *   F -->|成功| K[setCookie アクセス・リフレッシュ] --> G
 * ```
 */
export const auth = createMiddleware<Env>(async (c, next) => {
  if (
    PUBLIC_API_PATHS.has(c.req.path) ||
    MFA_STEP_BY_PATH.has(c.req.path) ||
    c.req.path.startsWith('/api/media/')
  ) {
    await next()
    return
  }
  c.header('Cache-Control', 'no-store')
  const accessToken = getCookie(c, ACCESS_TOKEN_COOKIE, 'host')
  if (accessToken !== undefined) {
    // 失敗を値（Result）として受け取る。runPromise のまま失敗させると reject になり、401 ではなく 500 になる。
    const verified = await Effect.runPromise(
      Effect.result(JwtService.verifyAccessToken({ token: accessToken })),
    )
    if (Result.isSuccess(verified)) {
      c.set('user', { id: verified.success.userId, deviceId: verified.success.deviceId })
      await next()
      return
    }
    // 例外のメッセージにはトークンそのものが含まれるので、ログには例外の種類（名前）だけを残す。
    // 期限切れは普通に起きるので、改ざんなどの invalid だけを警告にする。
    if (verified.failure.reason === 'invalid') {
      const { cause } = verified.failure
      Effect.runSync(
        Effect.logWarning(
          'invalid access token',
          cause instanceof Error ? cause.name : 'invalid sub',
        ),
      )
    }
  }
  const refreshToken = getCookie(c, REFRESH_TOKEN_COOKIE, 'host')
  if (refreshToken === undefined) {
    return c.json(
      {
        type: '/problems/unauthorized',
        title: 'Unauthorized',
        status: 401,
        detail: 'ログインが必要です',
        instance: c.req.path,
      } as const,
      401,
      { 'Content-Type': 'application/problem+json' },
    )
  }
  const refreshed = await Effect.runPromise(
    Effect.result(
      AuthUseCase.createRefreshedTokens({
        refreshToken,
        clientIp: c.var.clientIp,
        userAgent: c.var.userAgent,
      }),
    ),
  )
  if (Result.isFailure(refreshed)) {
    if (refreshed.failure._tag === 'DatabaseError') {
      Effect.runSync(Effect.logError('database error', refreshed.failure.cause))
      return c.json(
        {
          type: '/problems/service-unavailable',
          title: 'Service Unavailable',
          status: 503,
          detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
          instance: c.req.path,
        } as const,
        503,
        { 'Content-Type': 'application/problem+json' },
      )
    }
    return c.json(
      {
        type: '/problems/unauthorized',
        title: 'Unauthorized',
        status: 401,
        detail: 'ログインが必要です',
        instance: c.req.path,
      } as const,
      401,
      { 'Content-Type': 'application/problem+json' },
    )
  }
  setCookie(c, ACCESS_TOKEN_COOKIE, refreshed.success.accessToken, {
    prefix: 'host',
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    path: '/',
    maxAge: ACCESS_TOKEN_TTL_SEC,
  })
  setCookie(c, REFRESH_TOKEN_COOKIE, refreshed.success.refreshToken, {
    prefix: 'host',
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    path: '/',
    maxAge: REFRESH_TOKEN_TTL_SEC,
  })
  c.set('user', { id: refreshed.success.userId, deviceId: refreshed.success.deviceId })
  await next()
})

/**
 * 2 段階認証の 3 つのパス（setup / confirm / verify）のゲート。アクセストークンの代わりに、パスワードを確かめたときに
 * 出した 2 段階目待ちのトークン（__Host-mfa）を検証し、通ったら `c.var.mfaUser`（`{ id }`）を設定して次へ進める。
 * ほかのパスは何もせずに通す。
 *
 * トークンの手順（setup / verify）がパスと合っていることも確かめる。設定用のトークンでコードの入力はできず、
 * その逆もできない。ない・使えない・手順が違うときは、区別せずに 401 にする（パスワードからやり直す）。
 *
 * ```mermaid
 * flowchart TD
 *   A[リクエスト] --> B{2 段階認証のパス}
 *   B -->|いいえ| N[next]
 *   B -->|はい| C[Cache-Control: no-store]
 *   C --> D{verifyMfaToken が通り、手順がパスと合う}
 *   D -->|はい| G[c.set mfaUser] --> N
 *   D -->|いいえ| E[401 problem document]
 * ```
 */
export const mfa = createMiddleware<Env>(async (c, next) => {
  const step = MFA_STEP_BY_PATH.get(c.req.path)
  if (step === undefined) {
    await next()
    return
  }
  c.header('Cache-Control', 'no-store')
  const token = getCookie(c, MFA_TOKEN_COOKIE, 'host')
  if (token === undefined) {
    return c.json(
      {
        type: '/problems/unauthorized',
        title: 'Unauthorized',
        status: 401,
        detail: 'もう一度ログインしてください',
        instance: c.req.path,
      } as const,
      401,
      { 'Content-Type': 'application/problem+json' },
    )
  }
  const verified = await Effect.runPromise(Effect.result(JwtService.verifyMfaToken({ token })))
  if (Result.isFailure(verified) || verified.success.step !== step) {
    return c.json(
      {
        type: '/problems/unauthorized',
        title: 'Unauthorized',
        status: 401,
        detail: 'もう一度ログインしてください',
        instance: c.req.path,
      } as const,
      401,
      { 'Content-Type': 'application/problem+json' },
    )
  }
  c.set('mfaUser', { id: verified.success.userId })
  await next()
})
