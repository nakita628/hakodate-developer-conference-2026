import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { Avatar } from '@/components/ui/Avatar'
import { FollowButton } from '@/features/users/components/FollowButton'
import { useSuspenseUsersSuggested } from '@/hooks'

/** 「さらに表示」を押す前に表示するおすすめユーザーの件数 */
const INITIAL_VISIBLE = 3

/**
 * 右カラムの「おすすめユーザー」欄。最初は 3 人を表示し、「さらに表示」で全員を表示する。
 * 各行のアイコン・名前からプロフィールへ移動でき、隣の {@link FollowButton} でその場でフォローできる
 * （リンクとボタンは入れ子にせず兄弟として並べる）。
 *
 * `useSuspenseUsersSuggested()`（`GET /api/users/suggested`）で取得する。読み込み中・失敗は
 * `_authenticated` レイアウト側の `Suspense` / `ErrorBoundary` が扱う。0 人なら幅だけ確保した空の欄に
 * なる。大きい画面（`lg` 以上）でだけ表示する。
 *
 * キーは `['users', '/users/suggested']`。`staleTime: Infinity` なので、画面を移動しても自動では
 * 取り直さない。{@link FollowButton} でフォローしたときだけ、`['users']` の無効化で取り直される
 * （無効化は `staleTime` に関係なく効く）。
 */
export function RightPanel() {
  const { data: suggestedUsers } = useSuspenseUsersSuggested({ query: { staleTime: Infinity } })
  const [expanded, setExpanded] = useState(false)

  if (suggestedUsers.length === 0) return <div className="mx-2 my-4 hidden w-72 lg:block" />

  const visibleUsers = expanded ? suggestedUsers : suggestedUsers.slice(0, INITIAL_VISIBLE)
  const hasMore = !expanded && suggestedUsers.length > INITIAL_VISIBLE

  return (
    <aside aria-label="おすすめユーザー" className="mx-2 my-4 hidden lg:block">
      <div className="sticky top-2 w-72 rounded-2xl bg-[#16181c] p-4">
        <p className="font-bold">おすすめユーザー</p>
        <ul className="mt-2 flex flex-col gap-4">
          {visibleUsers.map((user) => (
            <li key={user.id} className="flex items-center justify-between gap-4">
              <Link
                to="/profile/$username"
                params={{ username: user.username }}
                className="flex items-center gap-2"
              >
                <Avatar src={user.profileImg} className="h-8 w-8" />
                <div className="flex flex-col">
                  <span className="w-28 truncate font-semibold tracking-tight">
                    {user.fullName}
                  </span>
                  <span className="text-sm text-gray-500">@{user.username}</span>
                </div>
              </Link>
              <FollowButton
                username={user.username}
                isFollowing={user.isFollowing}
                variant="white"
              />
            </li>
          ))}
        </ul>
        {hasMore && (
          <button
            type="button"
            onClick={() => {
              setExpanded(true)
            }}
            className="mt-3 cursor-pointer text-sm text-sky-500 hover:underline"
          >
            さらに表示
          </button>
        )}
      </div>
    </aside>
  )
}
