import { Link } from '@tanstack/react-router'
import type { InferResponseType } from 'hono/client'
import { FaArrowLeft } from 'react-icons/fa6'

import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { FollowButton } from '@/features/users/components/FollowButton'
import {
  useSuspenseAuthMe,
  useSuspenseInfiniteUsersUsernameFollowers,
  useSuspenseInfiniteUsersUsernameFollowing,
} from '@/hooks'
import type { client } from '@/lib'

/** `GET /api/users/{username}/followers`（`/following` も同じ形）が返す 1 ページの型 */
type FollowPage = InferResponseType<(typeof client.users)[':username']['followers']['$get'], 200>

/**
 * フォロワー / フォロー中の一覧の無限スクロール設定（カーソル方式）。ルートの loader（先読み）と
 * コンポーネント（描画）で同じ設定を使い、同じクエリキー
 * （`['users', '/users/:username/followers', 'infinite', { param: { username }, query: {} }]`。
 * フォロー中は `'/users/:username/following'`）を共有する。ここで足す `cursor` はキーに入らない
 * （ページは 1 つのキャッシュの `pages` に積まれる）。
 *
 * 次のページは、前のレスポンスの `nextCursor`（そのページの最後のユーザーの位置）から取る。
 * `nextCursor` が null なら最終ページ。
 *
 * @example
 * ```ts
 * useSuspenseInfiniteUsersUsernameFollowers({ param: { username }, query: {} }, followsPagination)
 * ```
 */
export const followsPagination = {
  /** 最初のページはカーソルなし（先頭から） */
  initialPageParam: null,
  /** 次のページのカーソルを返す。null ならもう次はない */
  getNextPageParam(lastPage: { nextCursor: string | null }) {
    return lastPage.nextCursor
  },
  /** 元のリクエスト引数の `query` にカーソルを足して、そのページを取るための引数にする */
  getRequestArgs(
    args: { param: { username: string }; query: { cursor?: string; rows?: unknown } },
    pageParam: unknown,
  ) {
    return typeof pageParam === 'string'
      ? { ...args, query: { ...args.query, cursor: pageParam } }
      : args
  },
} as const

/**
 * ユーザーの行を並べ、末尾までスクロールすると次のページを読み込む（無限スクロール）。表示するだけで、
 * データの取得は呼び出し側（Followers / Following）が持つ。
 *
 * - 各行: アイコン・表示名・ユーザー名・自己紹介と、フォローボタン（自分自身の行には出さない）。
 *   行のリンクからそのユーザーのプロフィールへ移動できる
 * - 末尾の番兵が画面に入ったら `onLoadMore` を呼ぶ。次のページの取得に失敗したら自動では読み直さず
 *   （番兵が画面に入ったままだと、失敗と再取得を繰り返してしまうため）、「もう一度読み込む」を出す
 */
function UserRows({
  pages,
  emptyText,
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  onLoadMore,
}: {
  /** 取得済みのページ（`useSuspenseInfinite…` の `data.pages`） */
  pages: readonly FollowPage[]
  /** 1 人もいないときに出す文言 */
  emptyText: string
  /** 次のページがあるか */
  hasNextPage: boolean
  /** 次のページを取得中か */
  isFetchingNextPage: boolean
  /** 次のページの取得に失敗したか */
  isFetchNextPageError: boolean
  /** 次のページを読み込む */
  onLoadMore: () => void
}) {
  const { data: authUser } = useSuspenseAuthMe()
  // フォローが増えて全ページを取り直すと、ページの境目がずれて同じユーザーが 2 回出ることがあるので除く
  const users = [
    ...new Map(pages.flatMap((page) => page.items).map((user) => [user.id, user])).values(),
  ]
  if (users.length === 0) {
    return <p className="my-4 text-center">{emptyText}</p>
  }

  return (
    <div>
      <ul>
        {users.map((user) => (
          <li
            key={user.id}
            className="flex items-center justify-between gap-4 border-b border-gray-700 p-4"
          >
            <Link
              to="/profile/$username"
              params={{ username: user.username }}
              className="flex min-w-0 flex-1 items-start gap-3"
            >
              <Avatar src={user.profileImg} className="h-10 w-10 shrink-0" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-bold">{user.fullName}</span>
                <span className="truncate text-sm text-gray-500">@{user.username}</span>
                {user.bio !== '' && (
                  <p className="mt-1 line-clamp-2 text-sm [overflow-wrap:anywhere]">{user.bio}</p>
                )}
              </div>
            </Link>
            {user.id !== authUser.id && (
              <FollowButton
                username={user.username}
                isFollowing={user.isFollowing}
                variant={user.isFollowing ? 'outline' : 'white'}
              />
            )}
          </li>
        ))}
      </ul>
      {hasNextPage && isFetchNextPageError && (
        <div className="flex flex-col items-center gap-2 p-4" role="alert">
          <p className="text-sm text-gray-500">ユーザーを読み込めませんでした</p>
          <Button variant="outline" size="sm" onClick={onLoadMore}>
            もう一度読み込む
          </Button>
        </div>
      )}
      {hasNextPage && !isFetchNextPageError && (
        <div
          ref={(el) => {
            if (el === null) return
            const observer = new IntersectionObserver((entries) => {
              if (entries[0]?.isIntersecting === true && !isFetchingNextPage) onLoadMore()
            })
            observer.observe(el)
            return () => {
              observer.disconnect()
            }
          }}
          className="flex justify-center p-4"
        >
          {isFetchingNextPage && <Spinner size="sm" />}
        </div>
      )}
    </div>
  )
}

/**
 * フォロワーの一覧。`useSuspenseInfiniteUsersUsernameFollowers`（`GET /api/users/{username}/followers`）で取り、
 * UserRows に渡す。キーはルートの loader と同じなので、1 ページ目はキャッシュヒットになる。
 */
function Followers({
  username,
}: {
  /** 一覧を表示するユーザーのユーザー名 */
  username: string
}) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } =
    useSuspenseInfiniteUsersUsernameFollowers({ param: { username }, query: {} }, followsPagination)
  return (
    <UserRows
      pages={data.pages}
      emptyText="まだフォロワーがいません"
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      // cancelRefetch: false にして、フォローのあとなどに全ページを取り直している最中なら、それを止めずに待つ
      onLoadMore={() => void fetchNextPage({ cancelRefetch: false })}
    />
  )
}

/**
 * フォロー中の一覧。`useSuspenseInfiniteUsersUsernameFollowing`（`GET /api/users/{username}/following`）で取り、
 * UserRows に渡す。キーはルートの loader と同じなので、1 ページ目はキャッシュヒットになる。
 */
function Following({
  username,
}: {
  /** 一覧を表示するユーザーのユーザー名 */
  username: string
}) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } =
    useSuspenseInfiniteUsersUsernameFollowing({ param: { username }, query: {} }, followsPagination)
  return (
    <UserRows
      pages={data.pages}
      emptyText="まだ誰もフォローしていません"
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      // cancelRefetch: false にして、フォローのあとなどに全ページを取り直している最中なら、それを止めずに待つ
      onLoadMore={() => void fetchNextPage({ cancelRefetch: false })}
    />
  )
}

/**
 * `/profile/{username}/followers` と `/profile/{username}/following` の画面。上にプロフィールへ戻るリンクと
 * 「フォロー中 / フォロワー」の切り替え（プロフィールの人数の並びと同じ順）を置き、その下にユーザーの一覧を無限スクロールで出す。
 *
 * - データ: Followers / Following が `useSuspenseInfinite…` で取る。読み込み中・失敗はルートの
 *   `pendingComponent` / `errorComponent` が扱う
 * - 各行のフォローボタン（FollowButton）は、成功すると `getUsersKey()`（`['users']`）を無効化する。
 *   この一覧のキーも `['users']` で始まるので、フォロー中かどうかと人数がまとめて取り直される
 */
export function FollowList({
  username,
  relation,
}: {
  /** 一覧を表示するユーザーのユーザー名 */
  username: string
  /** 一覧の種類。`followers` はフォロワー、`following` はフォロー中 */
  relation: 'followers' | 'following'
}) {
  return (
    <div className="min-h-screen min-w-0 flex-[4_4_0] border-r border-gray-700">
      <div className="flex items-center gap-6 px-4 py-2">
        <Link to="/profile/$username" params={{ username }} aria-label="プロフィールに戻る">
          <FaArrowLeft className="h-4 w-4" />
        </Link>
        <p className="truncate text-lg font-bold">@{username}</p>
      </div>
      <nav aria-label="一覧の切り替え" className="flex w-full border-b border-gray-700">
        <Link
          to="/profile/$username/following"
          params={{ username }}
          aria-current={relation === 'following' ? 'page' : undefined}
          className={`flex flex-1 justify-center p-3 hover:bg-gray-900 ${
            relation === 'following' ? 'border-b-2 border-sky-500 font-bold' : 'text-gray-500'
          }`}
        >
          フォロー中
        </Link>
        <Link
          to="/profile/$username/followers"
          params={{ username }}
          aria-current={relation === 'followers' ? 'page' : undefined}
          className={`flex flex-1 justify-center p-3 hover:bg-gray-900 ${
            relation === 'followers' ? 'border-b-2 border-sky-500 font-bold' : 'text-gray-500'
          }`}
        >
          フォロワー
        </Link>
      </nav>
      {relation === 'followers' ? (
        <Followers username={username} />
      ) : (
        <Following username={username} />
      )}
    </div>
  )
}
