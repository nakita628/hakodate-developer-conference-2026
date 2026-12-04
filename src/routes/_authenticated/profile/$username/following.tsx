import { createFileRoute, type ErrorComponentProps } from '@tanstack/react-router'
import { DetailedError } from 'hono/client'

import { PageSpinner } from '@/components/PageSpinner'
import { FollowList } from '@/features/users/components/FollowList'
import { getUsersUsernameFollowingInfiniteQueryOptions } from '@/hooks'
import { followsPagination } from '@/utils'

/**
 * `/profile/{username}/following`（フォロー中の一覧）。同じディレクトリの `index.tsx`（プロフィール）とは親子ではなく兄弟の
 * ルートなので、プロフィールの画面の中ではなく、別の画面として出す。
 *
 * loader で 1 ページ目を先読みする。FollowList と同じキー・同じページ設定（followsPagination）なので、
 * 描画はキャッシュヒットになる。
 */
export const Route = createFileRoute('/_authenticated/profile/$username/following')({
  loader: ({ context, params }) =>
    context.queryClient.infiniteQuery({
      ...getUsersUsernameFollowingInfiniteQueryOptions(
        { param: { username: params.username }, query: {} },
        followsPagination,
      ),
      staleTime: 'static',
    }),
  head: ({ params }) => ({
    meta: [{ title: `@${params.username} のフォロー中 / X クローン` }],
  }),
  pendingComponent: PageSpinner,
  errorComponent: FollowListError,
  component: RouteComponent,
})

function FollowListError({ error }: ErrorComponentProps) {
  return (
    <div className="min-h-screen min-w-0 flex-[4_4_0] border-r border-gray-700">
      <p className="mt-4 text-center text-lg">
        {error instanceof DetailedError && error.statusCode === 404
          ? 'ユーザーが見つかりません'
          : '一覧を読み込めませんでした'}
      </p>
    </div>
  )
}

function RouteComponent() {
  const { username } = Route.useParams()
  return <FollowList key={username} username={username} relation="following" />
}
