import { createFileRoute } from '@tanstack/react-router'

import { Spinner } from '@/components/ui/Spinner'
import { postsPagination } from '@/features/posts/components/PostList'
import { Timeline } from '@/features/posts/components/Timeline'
import { getPostsInfiniteQueryOptions } from '@/hooks'

/**
 * `/` — ホームのタイムライン（{@link Timeline}）を表示する。ログインが必要（`_authenticated` 配下）。
 *
 * `loader` で「おすすめ」フィードの 1 ページ目を先読みする。`Timeline` → `PostList` と同じ
 * クエリキー・同じ {@link postsPagination} を使うので、初回描画はキャッシュヒットになる。
 * 先読み中は `pendingComponent` のスピナーを表示する。
 *
 * - 使うキー: `['posts', '/posts', 'infinite', { query: { feed: 'all' } }]`
 *   （`PostList` の `useSuspenseInfinitePosts({ query: { feed: 'all' } }, postsPagination)` と同じ）
 * - `staleTime: 'static'`: キャッシュがあれば loader では取り直さない。投稿などの書き込み後は
 *   `['posts']` の無効化で取り直すので、戻ってきたときに古いままにはならない
 * - 「フォロー中」（`{ feed: 'following' }`）はキーが違う別のキャッシュなので、ここでは先読みせず
 *   タブを開いたときに取る
 */
export const Route = createFileRoute('/_authenticated/')({
  head: () => ({ meta: [{ title: 'ホーム / X クローン' }] }),
  loader: ({ context }) =>
    context.queryClient.infiniteQuery({
      ...getPostsInfiniteQueryOptions({ query: { feed: 'all' } }, postsPagination),
      staleTime: 'static',
    }),
  pendingComponent: () => (
    <div className="flex min-h-screen min-w-0 flex-[4_4_0] items-center justify-center border-r border-gray-700">
      <Spinner size="lg" />
    </div>
  ),
  component: Timeline,
})
