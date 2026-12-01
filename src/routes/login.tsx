import { createFileRoute, redirect } from '@tanstack/react-router'

import { LoginForm } from '@/features/auth/components/LoginForm'
import { fetchAuthUser } from '@/features/auth/guard'

/**
 * `/login` — ログインフォーム（{@link LoginForm}）を表示する。
 *
 * `beforeLoad` で {@link fetchAuthUser} を呼び、すでにログイン済みならフォームを出さずに `/` へ
 * リダイレクトする。未ログインのときは {@link fetchAuthUser} がキャッシュを `clear()` 済みなので、
 * 前のユーザーのデータが残った状態でフォームを開くことはない。
 */
export const Route = createFileRoute('/login')({
  head: () => ({ meta: [{ title: 'ログイン / X クローン' }] }),
  beforeLoad: async ({ context }) => {
    if ((await fetchAuthUser(context.queryClient)) !== null) throw redirect({ to: '/' })
  },
  component: LoginForm,
})
