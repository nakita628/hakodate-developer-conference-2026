import { createFileRoute, Outlet, redirect, useRouter } from '@tanstack/react-router'
import { Suspense } from 'react'

import { Button } from '@/components/ui/Button'
import { Sidebar } from '@/features/auth/components/Sidebar'
import { fetchAuthUser } from '@/features/auth/guard'
import { RightPanel } from '@/features/users/components/RightPanel'
import { ErrorBoundary } from '@/lib/ErrorBoundary'

/**
 * ログインが必要な画面をまとめるレイアウトルート（URL には現れない pathless ルート）。
 * `/`・`/notifications`・`/profile/$username` はこの下にある。
 *
 * `beforeLoad` で {@link fetchAuthUser} を呼び、未ログインなら描画前に `/login` へリダイレクトする。
 * 開こうとしていた URL を `redirect` に入れるので、ログインが終わるとその画面に戻る。ホーム（`/`）は
 * 戻り先がないときの行き先と同じなので付けない。
 * ログイン済みなら `me` がキャッシュ（キー `['auth', '/auth/me']`）に入るので、子の `useSuspenseAuthMe()`
 * （同じキーを読む）は待たずに使える。
 *
 * ```mermaid
 * flowchart TD
 *   Nav["保護された URL へ遷移<br/>/, /notifications, /profile/$username"] --> BL["beforeLoad<br/>fetchAuthUser(queryClient)"]
 *   BL -->|GET /api/auth/me 200| Layout["AppLayout を描画<br/>Sidebar + Outlet + RightPanel"]
 *   BL -->|401 / 404<br/>キャッシュを clear して null| Login["redirect → /login"]
 *   BL -->|5xx / 通信失敗<br/>throw| Error["AuthenticatedError を描画"]
 * ```
 */
export const Route = createFileRoute('/_authenticated')({
  beforeLoad: async ({ context, location, preload }) => {
    if ((await fetchAuthUser(context.queryClient, { preload })) === null) {
      throw redirect({
        to: '/login',
        search: location.href === '/' ? {} : { redirect: location.href },
      })
    }
  },
  component: AppLayout,
  errorComponent: AuthenticatedError,
})

/**
 * ログインの確認（`beforeLoad`）が 5xx や通信の失敗で終わったときの表示。
 *
 * ログインの状態は分からないだけなので、ログイン画面には移さない。「もう一度読み込む」で
 * `router.invalidate()` を呼び、`beforeLoad` からやり直す。
 */
function AuthenticatedError() {
  const router = useRouter()
  return (
    <div className="mt-16 flex flex-col items-center gap-3" role="alert">
      <p className="text-lg">読み込みに失敗しました。時間をおいて再度お試しください</p>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          void router.invalidate()
        }}
      >
        もう一度読み込む
      </Button>
    </div>
  )
}

/**
 * ログイン後の 3 カラムレイアウト。左にナビゲーション（{@link Sidebar}）、中央に子ルート、
 * 右におすすめユーザー（{@link RightPanel}）を表示する。
 *
 * 右カラムは独自の `ErrorBoundary` / `Suspense` で囲んでいるので、おすすめユーザーの取得が遅い・
 * 失敗しても中央のタイムラインの表示は止まらない（失敗時は空の右カラムになる）。
 * {@link Sidebar} の `me` は `beforeLoad` で先読み済みなので待たない。
 */
function AppLayout() {
  return (
    <div className="mx-auto flex max-w-6xl">
      <Sidebar />
      <Outlet />
      <ErrorBoundary fallback={<div className="mx-2 my-4 hidden w-72 lg:block" />}>
        <Suspense fallback={<div className="mx-2 my-4 hidden w-72 lg:block" />}>
          <RightPanel />
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}
