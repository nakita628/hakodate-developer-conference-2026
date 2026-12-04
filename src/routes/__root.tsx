import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, HeadContent, Link, Outlet } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'

/**
 * すべてのルートの親（ルートルート）。子ルートを `<Outlet />` に描画し、Router の開発ツールを置く。
 *
 * context の型を `{ queryClient }` に固定しているので、子ルートの `beforeLoad` / `loader` は
 * `context.queryClient` を型付きで使える（実体は `src/main.tsx` の `createRouter` で渡す）。
 * コンポーネントの `useQueryClient()` と同じインスタンスなので、loader が入れたキャッシュを
 * コンポーネントがそのまま読める。
 *
 * `<HeadContent />` は、各ルートの `head` に書いたタイトルを `document.title` に反映する。画面を移るたびに
 * タイトルが変わるので、スクリーンリーダーがどの画面に来たかを読み上げ、タブや履歴でも区別できる。
 *
 * どのルートにも当たらない URL では {@link NotFound} を出す。
 */
export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({ meta: [{ title: 'X クローン' }] }),
  component: () => (
    <>
      <HeadContent />
      <Outlet />
      <TanStackRouterDevtools />
    </>
  ),
  notFoundComponent: NotFound,
})

/** どのルートにも当たらない URL を開いたときの表示。ホームへのリンクを出す */
function NotFound() {
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-extrabold">ページが見つかりません</h1>
      <p className="text-sm text-gray-400">
        URL が間違っているか、ページが削除された可能性があります。
      </p>
      <Link to="/" className="text-sky-500 hover:underline">
        ホームへ
      </Link>
    </div>
  )
}
