import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { parseResponse } from 'hono/client'
import * as z from 'zod'

import { TotpSetup } from '@/features/auth/components/TotpSetup'
import { fetchAuthUser } from '@/features/auth/guard'
import { client } from '@/lib'

/**
 * `/two-factor/setup` — 2 段階認証の設定（{@link TotpSetup}）。アカウントを作ったあとと、未設定のユーザーが
 * ログインしたときに移ってくる。
 *
 * loader で設定を始め（`POST /api/auth/totp/setup`）、秘密の値と URI を受け取る。2 段階目待ちの Cookie がない・
 * 期限切れのとき（401）や、すでに設定済みのとき（409）は、ログインからやり直してもらう。
 *
 * この loader は呼ぶたびにサーバーで新しい秘密の値を作る（読み取りではなく書き込み）。そのため、
 * - `preload: false`: リンクへのホバーでは走らせない
 * - `staleTime: Infinity`: この画面にいる間は取り直さない（取り直すと、読み取った QR コードと食い違う）
 * - `gcTime: 0`: 画面を離れたら結果を捨てる。次に来たとき（ログインし直したあと）は改めて設定を始める
 */
export const Route = createFileRoute('/two-factor/setup')({
  head: () => ({ meta: [{ title: '2 段階認証の設定 / X クローン' }] }),
  // redirect はログイン後の戻り先。外部サイトへ飛ばされないよう、自サイト内のパス（`/` で始まり `//`・`/\` で始まらない）だけ受け付ける
  validateSearch: z
    .object({
      redirect: z
        .string()
        .regex(/^\/(?![/\\])/u)
        .optional()
        .catch(undefined),
    })
    .readonly(),
  beforeLoad: async ({ context, search, preload }) => {
    if ((await fetchAuthUser(context.queryClient, { preload })) !== null) {
      throw redirect({ href: search.redirect ?? '/' })
    }
  },
  loader: () => parseResponse(client.auth.totp.setup.$post()),
  preload: false,
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: 0,
  errorComponent: SetupError,
  component: RouteComponent,
})

/** 設定を始められなかったときの表示。戻り先（`redirect`）を引き継いでログインからやり直してもらう */
function SetupError() {
  const search = Route.useSearch()
  return (
    <div
      className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6"
      role="alert"
    >
      <p>2 段階認証の手続きを続けられません。もう一度ログインしてください。</p>
      <Link to="/login" search={search} className="text-sky-500 hover:underline">
        ログイン画面へ
      </Link>
    </div>
  )
}

/** loader で受け取った秘密の値と URI を {@link TotpSetup} に渡す。 */
function RouteComponent() {
  const { secret, uri } = Route.useLoaderData()
  return <TotpSetup secret={secret} uri={uri} />
}
