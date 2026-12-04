import { createFileRoute, redirect } from '@tanstack/react-router'
import * as z from 'zod'

import { SignupForm } from '@/features/auth/components/SignupForm'
import { fetchAuthUser } from '@/features/auth/guard'

/**
 * `/signup` — アカウント作成フォーム（{@link SignupForm}）を表示する。
 *
 * `beforeLoad` で {@link fetchAuthUser} を呼び、すでにログイン済みならフォームを出さずに戻り先
 * （search の `redirect`。なければ `/`）へリダイレクトする。未ログインのときは {@link fetchAuthUser} がキャッシュを `clear()` 済みなので、
 * 前のユーザーのデータが残った状態でフォームを開くことはない。
 */
export const Route = createFileRoute('/signup')({
  head: () => ({ meta: [{ title: 'アカウント作成 / X クローン' }] }),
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
  component: SignupForm,
})
