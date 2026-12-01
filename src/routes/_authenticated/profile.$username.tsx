import { createFileRoute, type ErrorComponentProps } from '@tanstack/react-router'
import { DetailedError } from 'hono/client'

import { ProfileHeaderSkeleton } from '@/components/ui/ProfileHeaderSkeleton'
import { PostFeed } from '@/features/posts/components/PostFeed'
import { postsPagination } from '@/features/posts/components/PostList'
import { ProfileView } from '@/features/profile/components/ProfileView'
import { FollowButton } from '@/features/users/components/FollowButton'
import { getPostsInfiniteQueryOptions, getUsersUsernameQueryOptions } from '@/hooks'

/**
 * `/profile/$username` — ユーザーのプロフィール（{@link ProfileView}）と、そのユーザーのポスト一覧
 * （{@link PostFeed}）を表示する。feature どうしは import し合わないので、フォローボタン（users）と
 * ポスト一覧（posts）はここで組み合わせる。
 * ログインが必要（`_authenticated` 配下）。
 *
 * `loader` でプロフィールとポスト 1 ページ目を並行して先読みする。読み込み中は
 * {@link ProfileHeaderSkeleton}、loader が失敗したときは {@link ProfileError} を表示する。
 *
 * 使うキー（どちらも `ProfileView` / `PostFeed` の hook と同じなので、初回描画はキャッシュヒットになる）:
 * - プロフィール: `['users', '/users/:username', { param: { username } }]`（`useSuspenseUsersUsername`）
 * - ポスト一覧: `['posts', '/posts', 'infinite', { query: { author: username } }]`
 *   （`PostFeed` → `PostList` の `useSuspenseInfinitePosts`）
 *
 * `username` がキーに入るので、ユーザーごとに別々にキャッシュされる。`staleTime: 'static'` なので
 * 一度開いたユーザーはキャッシュから表示し、フォロー・プロフィール更新・投稿のあとは `['users']` /
 * `['posts']` の無効化で取り直す。
 */
export const Route = createFileRoute('/_authenticated/profile/$username')({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.query({
        ...getUsersUsernameQueryOptions({ param: { username: params.username } }),
        staleTime: 'static',
      }),
      context.queryClient.infiniteQuery({
        ...getPostsInfiniteQueryOptions({ query: { author: params.username } }, postsPagination),
        staleTime: 'static',
      }),
    ]),
  head: ({ loaderData, params }) => ({
    meta: [
      {
        title:
          loaderData !== undefined
            ? `${loaderData[0].fullName}（@${loaderData[0].username}） / X クローン`
            : `@${params.username} / X クローン`,
      },
    ],
  }),
  pendingComponent: () => (
    <div className="min-h-screen min-w-0 flex-[4_4_0] border-r border-gray-700">
      <ProfileHeaderSkeleton />
    </div>
  ),
  errorComponent: ProfileError,
  component: RouteComponent,
})

/**
 * loader が失敗したときの表示。
 *
 * 「ユーザーが見つかりません」と言えるのは API が 404 を返したときだけ。通信失敗や 5xx でも同じ文言を
 * 出すと、存在するユーザーを「いない」と誤って伝えてしまうので、それ以外は読み込みの失敗として表示する。
 *
 * @param props.error - loader が投げたエラー（API の失敗なら `hono/client` の `DetailedError`）
 */
function ProfileError({ error }: ErrorComponentProps) {
  return (
    <div className="min-h-screen min-w-0 flex-[4_4_0] border-r border-gray-700">
      <p className="mt-4 text-center text-lg">
        {error instanceof DetailedError && error.statusCode === 404
          ? 'ユーザーが見つかりません'
          : 'プロフィールを読み込めませんでした'}
      </p>
    </div>
  )
}

/** URL の `$username` で、プロフィールのヘッダーとポスト一覧を並べる。 */
function RouteComponent() {
  const { username } = Route.useParams()
  return (
    <div className="min-h-screen min-w-0 flex-[4_4_0] border-r border-gray-700">
      <ProfileView
        key={username}
        username={username}
        renderFollowButton={(user) => <FollowButton {...user} variant="outline" />}
      />
      <PostFeed query={{ author: username }} />
    </div>
  )
}
