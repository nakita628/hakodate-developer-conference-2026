import { createFileRoute, type ErrorComponentProps } from '@tanstack/react-router'
import { DetailedError } from 'hono/client'

import { Spinner } from '@/components/ui/Spinner'
import { FollowList, followsPagination } from '@/features/users/components/FollowList'
import { getUsersUsernameFollowersInfiniteQueryOptions } from '@/hooks'

/**
 * `/profile/{username}/followers`（フォロワーの一覧）。ファイル名の `$username_` の `_` は、プロフィールのルート
 * （`profile.$username.tsx`）の子にしない、という意味（プロフィールの画面の中ではなく、別の画面として出す）。
 *
 * loader で 1 ページ目を先読みする。FollowList と同じキー・同じページ設定（followsPagination）なので、
 * 描画はキャッシュヒットになる。
 */
export const Route = createFileRoute('/_authenticated/profile/$username_/followers')({
  loader: ({ context, params }) =>
    context.queryClient.infiniteQuery({
      ...getUsersUsernameFollowersInfiniteQueryOptions(
        { param: { username: params.username }, query: {} },
        followsPagination,
      ),
      staleTime: 'static',
    }),
  head: ({ params }) => ({
    meta: [{ title: `@${params.username} のフォロワー / X クローン` }],
  }),
  pendingComponent: () => (
    <div className="flex min-h-screen min-w-0 flex-[4_4_0] items-center justify-center border-r border-gray-700">
      <Spinner size="lg" />
    </div>
  ),
  errorComponent: FollowListError,
  component: RouteComponent,
})

/** 一覧を読み込めなかったときの表示。ユーザーが存在しない（404）ときは、そのことを伝える */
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

/** フォロワーの一覧。ユーザーが変わったら `key` で作り直す */
function RouteComponent() {
  const { username } = Route.useParams()
  return <FollowList key={username} username={username} relation="followers" />
}
