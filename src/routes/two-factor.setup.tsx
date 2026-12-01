import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { parseResponse } from 'hono/client'

import { TotpSetup } from '@/features/auth/components/TotpSetup'
import { fetchAuthUser } from '@/features/auth/guard'
import { client } from '@/lib'

/**
 * `/two-factor/setup` — 2 段階認証の設定（{@link TotpSetup}）。アカウントを作ったあとと、未設定のユーザーが
 * ログインしたときに移ってくる。
 *
 * loader で設定を始め（`POST /api/auth/totp/setup`）、秘密の値と URI を受け取る。2 段階目待ちの Cookie がない・
 * 期限切れのとき（401）や、すでに設定済みのとき（409）は、ログインからやり直してもらう。
 */
export const Route = createFileRoute('/two-factor/setup')({
  head: () => ({ meta: [{ title: '2 段階認証の設定 / X クローン' }] }),
  beforeLoad: async ({ context }) => {
    if ((await fetchAuthUser(context.queryClient)) !== null) throw redirect({ to: '/' })
  },
  loader: () => parseResponse(client.auth.totp.setup.$post()),
  errorComponent: () => (
    <div
      className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6"
      role="alert"
    >
      <p>2 段階認証の手続きを続けられません。もう一度ログインしてください。</p>
      <Link to="/login" className="text-sky-500 hover:underline">
        ログイン画面へ
      </Link>
    </div>
  ),
  component: RouteComponent,
})

/** loader で受け取った秘密の値と URI を {@link TotpSetup} に渡す。 */
function RouteComponent() {
  const { secret, uri } = Route.useLoaderData()
  return <TotpSetup secret={secret} uri={uri} />
}
