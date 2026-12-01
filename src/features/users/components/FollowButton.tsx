import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'

import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import {
  getPostsInfiniteQueryKey,
  getUsersKey,
  useDeleteUsersUsernameFollow,
  usePutUsersUsernameFollow,
} from '@/hooks'

/**
 * フォロー / フォロー解除ボタン。`isFollowing` に応じて「フォロー」/「フォロー解除」を表示し、
 * 押すと `usePutUsersUsernameFollow()` / `useDeleteUsersUsernameFollow()`
 * （`PUT` / `DELETE /api/users/:username/follow`）を呼ぶ。
 *
 * 楽観的更新はせず、処理中はスピナーを出してボタンを無効化する。表示が切り替わるのは成功後の
 * 再取得で `isFollowing` が変わったとき。失敗したらエラーをトースト表示する。
 *
 * 成功時に無効化するクエリキーは次のとおり:
 *
 * ```mermaid
 * flowchart LR
 *   M[follow / unfollow mutation] -->|onSuccess invalidate| K1[(getUsersKey)]
 *   M -->|onSuccess invalidate| K2[("getPostsInfiniteQueryKey({ feed: 'following' })")]
 * ```
 *
 * - `getUsersKey()`（`['users']`）: 相手のプロフィール（`isFollowing` とフォロワー数。
 *   `['users', '/users/:username', …]`）と、おすすめユーザー一覧（`['users', '/users/suggested']`。
 *   フォローした相手はおすすめから外れる）が変わるため。先頭の `['users']` で両方まとめて取り直す
 * - フォロー中タイムライン（`['posts', '/posts', 'infinite', { query: { feed: 'following' } }]`）:
 *   表示されるポストの作者が変わるため。「おすすめ」やユーザー別のポスト一覧は
 *   フォローに左右されないので取り直さない
 *
 * 自分の情報（`getAuthMeQueryKey()`）はフォロー数を持たないので無効化しない。
 *
 * @example
 * ```tsx
 * <FollowButton username="alice" isFollowing={user.isFollowing} variant="outline" />
 * ```
 */
export function FollowButton({
  username,
  isFollowing,
  variant,
}: {
  /** フォロー / フォロー解除する相手のユーザー名 */
  username: string
  /** 自分がすでにフォローしているか（ボタンの文言と、押したときの操作が決まる） */
  isFollowing: boolean
  /** ボタンの見た目。おすすめ欄では `white`、プロフィール画面では `outline` */
  variant: 'white' | 'outline'
}) {
  const queryClient = useQueryClient()
  const mutation = {
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: getUsersKey() }),
        queryClient.invalidateQueries({
          queryKey: getPostsInfiniteQueryKey({ query: { feed: 'following' } }),
        }),
      ]),
  }
  const follow = usePutUsersUsernameFollow({ mutation })
  const unfollow = useDeleteUsersUsernameFollow({ mutation })
  const isPending = follow.isPending || unfollow.isPending

  const label = isFollowing ? 'フォロー解除' : 'フォロー'

  return (
    <Button
      variant={variant}
      size="sm"
      disabled={isPending}
      onClick={() => {
        ;(isFollowing ? unfollow : follow).mutate(
          { param: { username } },
          {
            onError: () => {
              toast.error(isFollowing ? 'フォロー解除できませんでした' : 'フォローできませんでした')
            },
          },
        )
      }}
    >
      {isPending ? <Spinner size="sm" /> : label}
    </Button>
  )
}
