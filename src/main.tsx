import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { DetailedError } from 'hono/client'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'react-hot-toast'

import { routeTree } from '@/routeTree.gen'

/**
 * アプリ全体で 1 つだけ使う TanStack Query のクライアント。
 *
 * ルーターの context にも渡しているので、各ルートの `beforeLoad` / `loader` は
 * `context.queryClient` から同じキャッシュを読み書きできる（先読みした結果をコンポーネントが使い回せる）。
 *
 * - 役割: サーバーのデータをキー（`['posts', '/posts', 'infinite', { query: { feed: 'all' } }]` など。
 *   `src/hooks/index.ts` が生成する）ごとにキャッシュする。loader の先読み・コンポーネントの `useXxx()`・
 *   書き込み後の `invalidateQueries` / `setQueryData` / `clear()` は、すべてこの 1 つのキャッシュに対して行う
 * - `staleTime: 0`（取ったデータはすぐ古い扱い）と、使われなくなったキャッシュを 5 分で破棄するのは
 *   TanStack Query の既定のまま。取り直しの頻度は、ルートの loader の `staleTime: 'static'` や各 hook の
 *   オプションで個別に決める
 * - 再試行は 5xx と通信の失敗だけ（3 回まで）。4xx は何度送っても同じ結果になるので、すぐ失敗にする
 * - 使っている途中でセッションが切れたら（クエリや操作が 401 になったら）、`/login` に移す。
 *   `/login` の `beforeLoad`（`fetchAuthUser`）がキャッシュを空にする
 *
 * ```mermaid
 * flowchart LR
 *   Loader["route loader / beforeLoad<br/>context.queryClient"] -->|先読み| QC[(queryClient のキャッシュ)]
 *   QC -->|同じキーならキャッシュヒット| Comp["コンポーネント<br/>useSuspenseXxx()"]
 *   Mut["mutation の onSuccess"] -->|invalidateQueries / setQueryData / clear| QC
 * ```
 */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      // /auth/me の 401 はゲート（fetchAuthUser）が扱う。ここで移ると /login の beforeLoad と行き来し続ける
      if (
        error instanceof DetailedError &&
        error.statusCode === 401 &&
        query.queryKey[0] !== 'auth'
      ) {
        void router.navigate({ to: '/login' })
      }
    },
  }),
  mutationCache: new MutationCache({
    onError: (error) => {
      if (error instanceof DetailedError && error.statusCode === 401) {
        void router.navigate({ to: '/login' })
      }
    },
  }),
  defaultOptions: {
    queries: {
      retry: (failureCount, error) =>
        !(error instanceof DetailedError && error.statusCode < 500) && failureCount < 3,
    },
  },
})

/**
 * リンクにホバー・フォーカスした時点で移り先を先読みする（`defaultPreload: 'intent'`）。データは TanStack Query の
 * キャッシュに置き、取り直すかどうかは Query 側に任せるので、ルーター側では取っておかない（`defaultPreloadStaleTime: 0`）。
 */
const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent',
  defaultPreloadStaleTime: 0,
})

/**
 * ルーターの型を TanStack Router に登録する。これで `<Link to>` / `navigate({ to })` / `params` が
 * 実在するルートとその引数で型検査され、存在しないパスへのリンクがコンパイル時に分かる。
 */
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

const rootElement = document.getElementById('root')
if (rootElement === null) {
  throw new Error('Root element not found')
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster />
      <ReactQueryDevtools />
    </QueryClientProvider>
  </StrictMode>,
)
