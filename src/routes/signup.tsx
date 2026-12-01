import { createFileRoute, redirect } from '@tanstack/react-router'

import { SignupForm } from '@/features/auth/components/SignupForm'
import { fetchAuthUser } from '@/features/auth/guard'

/**
 * `/signup` — アカウント作成フォーム（{@link SignupForm}）を表示する。
 *
 * `beforeLoad` で {@link fetchAuthUser} を呼び、すでにログイン済みならフォームを出さずに `/` へ
 * リダイレクトする。未ログインのときは {@link fetchAuthUser} がキャッシュを `clear()` 済みなので、
 * 前のユーザーのデータが残った状態でフォームを開くことはない。
 */
export const Route = createFileRoute('/signup')({
  head: () => ({ meta: [{ title: 'アカウント作成 / X クローン' }] }),
  beforeLoad: async ({ context }) => {
    if ((await fetchAuthUser(context.queryClient)) !== null) throw redirect({ to: '/' })
  },
  component: SignupForm,
})
