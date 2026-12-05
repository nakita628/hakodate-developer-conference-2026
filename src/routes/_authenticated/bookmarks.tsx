import { createFileRoute } from '@tanstack/react-router'

import { PageSpinner } from '@/components/PageSpinner'
import { Bookmarks } from '@/features/posts/components/Bookmarks'
import { getPostsInfiniteQueryOptions } from '@/hooks'
import { postsPagination } from '@/utils'

/**
 * `/bookmarks` — 自分がブックマークしたポストの一覧（{@link Bookmarks}）を表示する。ログインが必要
 * （`_authenticated` 配下）。
 *
 * `loader` でブックマークの 1 ページ目を先読みし、長引くと `pendingComponent` のスピナー（`PageSpinner`）を表示する。
 *
 * - 使うキー: `['posts', '/posts', 'infinite', { query: { feed: 'bookmarks' } }]`
 *   （`Bookmarks` → `PostFeed` → `PostList` の `useSuspenseInfinitePosts` と同じ）
 * - `staleTime: 'static'`: キャッシュがあれば loader では取り直さない。ブックマークの追加・解除のあとは
 *   `['posts']` の無効化で取り直すので、戻ってきたときに古いままにはならない
 */
export const Route = createFileRoute('/_authenticated/bookmarks')({
  head: () => ({ meta: [{ title: 'ブックマーク / X クローン' }] }),
  loader: ({ context }) =>
    context.queryClient.infiniteQuery({
      ...getPostsInfiniteQueryOptions({ query: { feed: 'bookmarks' } }, postsPagination),
      staleTime: 'static',
    }),
  pendingComponent: PageSpinner,
  component: Bookmarks,
})
