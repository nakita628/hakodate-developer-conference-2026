import { useQueryErrorResetBoundary } from '@tanstack/react-query'
import { type ComponentProps, Suspense, useState } from 'react'

import { Button } from '@/components/ui/Button'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'
import { PostSkeleton } from '@/components/ui/PostSkeleton'

import { PostList } from './PostList'

/**
 * ポスト一覧のデータ取得の**境界**をまとめたコンポーネント。
 *
 * 失敗（{@link ErrorBoundary}）と読み込み中（{@link Suspense}）をここ 1 か所で扱うので、子の
 * {@link PostList} は成功したデータだけを同期的に扱えばよい。実際の読み込みは `PostList` の
 * `useSuspenseInfinitePosts(query)` で行い、このコンポーネントは待つことと失敗を受け止めることだけを担う。
 *
 * データはルートの loader（`src/routes/_authenticated/index.tsx` など）が `queryClient.infiniteQuery`
 * で**先読み**して QueryClient のキャッシュを温めている。そのため初回描画はキャッシュヒットになり、
 * `Suspense` のフォールバックはちらつかない。キャッシュがないときだけ hono クライアント
 * （`client.posts.$get`）が API を呼び、その間スケルトンが表示される。
 *
 * 取得の流れ（loader の先読みとコンポーネントの描画は同じクエリキーを共有する）:
 *
 * ```mermaid
 * flowchart TD
 *   Loader["route loader<br/>infiniteQuery(getPostsInfiniteQueryOptions)"] -->|キャッシュを温める| QC[(QueryClient cache<br/>getPostsInfiniteQueryKey)]
 *   subgraph Boundary["PostFeed（境界）"]
 *     EB["ErrorBoundary<br/>resetKey = query と再試行の回数"]
 *     SUS["Suspense<br/>fallback = スケルトン"]
 *   end
 *   EB --> SUS --> PL["PostList<br/>useSuspenseInfinitePosts(query)"]
 *   PL -->|キャッシュヒット: 同期的に返る| QC
 *   QC -.->|キャッシュミス: promise を throw| SUS
 *   PL -.->|ミス時のみ取得| Client["hono client<br/>client.posts.$get"]
 *   Client -->|parseResponse| API[("/api/posts")]
 *   PL -.->|error を throw| EB
 * ```
 *
 * `query` を `resetKey` に渡しているのが重要。`query` が変わったとき（フィード（おすすめ / フォロー中）や
 * 投稿者の切り替え）に前のクエリのエラー状態をリセットし、新しいクエリで再試行する。これがないと、
 * 一度エラーになったタブは切り替えた後も失敗表示のままになる。
 * 失敗表示の「もう一度読み込む」は、再試行の回数を増やして `resetKey` を変える（プロフィール画面のように
 * `query` が変わらない画面でも、画面を移らずに読み直せる）。
 *
 * キーは `['posts', '/posts', 'infinite', { query }]`。`query` がキーに入るので、`{ feed: 'all' }`・
 * `{ feed: 'following' }`・`{ author: 'alice' }` はそれぞれ別にキャッシュされ、一度開いたものは
 * 切り替えても取り直さずに表示できる。
 *
 * @param query - 取得条件（`{ feed }` または `{ author }`）。クエリキーの一部なのでキャッシュも分かれる。
 * @see {@link PostList} 成功時の描画（`useSuspenseInfinitePosts`）
 *
 * @example
 * ```tsx
 * <PostFeed query={{ feed: 'following' }} />
 * <PostFeed query={{ author: 'alice' }} />
 * ```
 */
export function PostFeed({ query }: ComponentProps<typeof PostList>) {
  const [retryCount, setRetryCount] = useState(0)
  const { reset } = useQueryErrorResetBoundary()
  return (
    <ErrorBoundary
      resetKey={`${JSON.stringify(query)}:${retryCount}`}
      fallback={
        <div className="my-4 flex flex-col items-center gap-2" role="alert">
          <p className="text-red-500">読み込みに失敗しました</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              reset()
              setRetryCount((count) => count + 1)
            }}
          >
            もう一度読み込む
          </Button>
        </div>
      }
    >
      <Suspense
        fallback={
          <div className="flex flex-col">
            <PostSkeleton />
            <PostSkeleton />
            <PostSkeleton />
          </div>
        }
      >
        <PostList query={query} />
      </Suspense>
    </ErrorBoundary>
  )
}
