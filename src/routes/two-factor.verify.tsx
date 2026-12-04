import { createFileRoute, redirect } from '@tanstack/react-router'
import * as z from 'zod'

import { TotpVerifyForm } from '@/features/auth/components/TotpVerifyForm'
import { fetchAuthUser } from '@/features/auth/guard'

/**
 * `/two-factor/verify` — ログインの 2 段階目（{@link TotpVerifyForm}）。2 段階認証を設定済みのユーザーが
 * パスワードでログインしたあとに移ってくる。すでにログイン済みなら戻り先（search の `redirect`。なければ `/`）へ移す。
 */
export const Route = createFileRoute('/two-factor/verify')({
  head: () => ({ meta: [{ title: '2 段階認証 / X クローン' }] }),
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
  component: TotpVerifyForm,
})
