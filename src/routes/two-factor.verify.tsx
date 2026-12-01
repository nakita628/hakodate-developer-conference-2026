import { createFileRoute, redirect } from '@tanstack/react-router'

import { TotpVerifyForm } from '@/features/auth/components/TotpVerifyForm'
import { fetchAuthUser } from '@/features/auth/guard'

/**
 * `/two-factor/verify` — ログインの 2 段階目（{@link TotpVerifyForm}）。2 段階認証を設定済みのユーザーが
 * パスワードでログインしたあとに移ってくる。すでにログイン済みなら `/` へ移す。
 */
export const Route = createFileRoute('/two-factor/verify')({
  head: () => ({ meta: [{ title: '2 段階認証 / X クローン' }] }),
  beforeLoad: async ({ context }) => {
    if ((await fetchAuthUser(context.queryClient)) !== null) throw redirect({ to: '/' })
  },
  component: TotpVerifyForm,
})
