import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, HeadContent, Outlet } from '@tanstack/react-router'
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
})
