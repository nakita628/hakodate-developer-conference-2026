import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import toast from 'react-hot-toast'
import { BiLogOut } from 'react-icons/bi'
import { FaBookmark, FaUser } from 'react-icons/fa'
import { IoNotifications } from 'react-icons/io5'
import { MdHomeFilled } from 'react-icons/md'
import { SiX } from 'react-icons/si'

import { Avatar } from '@/components/ui/Avatar'
import { useSuspenseAuthMe, usePostAuthLogout, useNotifications } from '@/hooks'

/**
 * ログイン後の画面の左カラム。ホーム・通知・ブックマーク・プロフィールへのナビゲーションと、自分のアイコン・名前・
 * ログアウトボタンを表示する。狭い画面ではアイコンだけになる。
 *
 * - `useSuspenseAuthMe()` で自分の情報を取る（キー `['auth', '/auth/me']`。`_authenticated` の
 *   `beforeLoad` が同じキーで先読み済みなので待たない）
 * - `useNotifications({ query: { rows: 1 } })` で通知を取り、未読件数を通知アイコンのバッジに出す
 *   （100 件以上は `99+`）。Suspense を使わないので、取得中はバッジなしで表示される。
 *   キーは `['notifications', '/notifications', { query: { rows: 1 } }]` で、通知一覧の画面
 *   （`['notifications', '/notifications', 'infinite', { query: {} }]`）とは別のキャッシュになる。
 *   どちらも `['notifications']` で始まるので、既読・削除のあとの `getNotificationsKey()` の無効化
 *   1 回で両方が取り直される
 * - 下部の自分の欄: アイコン・名前はプロフィールへのリンク、隣にログアウトボタンを置く（リンクと
 *   ボタンは入れ子にせず兄弟として並べる）
 * - ログアウト: `usePostAuthLogout()` が成功したら `queryClient.clear()` でキャッシュをすべて破棄し
 *   （同じタブで次にログインした人に前のユーザーのデータを見せない）、`/login` へ移動する。
 *   失敗したらエラーをトースト表示する
 */
export function Sidebar() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: authUser } = useSuspenseAuthMe()
  const logout = usePostAuthLogout({
    mutation: {
      onSuccess: () => {
        queryClient.clear()
      },
    },
  })

  const { data: notifications } = useNotifications({ query: { rows: 1 } })
  const unreadCount = notifications?.unreadCount ?? 0

  return (
    <div className="w-20 md:w-52 md:flex-[2_2_0]">
      <div className="sticky top-0 flex h-screen w-20 flex-col border-r border-gray-700 md:w-full">
        <Link to="/" aria-label="ホーム" className="flex justify-center md:justify-start">
          <SiX
            aria-hidden="true"
            className="m-2 h-12 w-12 rounded-full fill-white p-2 hover:bg-stone-900"
          />
        </Link>

        <ul className="mt-4 flex flex-col gap-3">
          <li className="flex justify-center md:justify-start">
            <Link
              to="/"
              className="flex max-w-fit cursor-pointer items-center gap-3 rounded-full py-2 pr-4 pl-2 transition-all duration-300 hover:bg-stone-900"
            >
              <MdHomeFilled aria-hidden="true" className="h-7 w-7" />
              <span className="sr-only text-lg md:not-sr-only">ホーム</span>
            </Link>
          </li>
          <li className="flex justify-center md:justify-start">
            <Link
              to="/notifications"
              aria-label={unreadCount > 0 ? `通知（未読 ${unreadCount} 件）` : '通知'}
              className="flex max-w-fit cursor-pointer items-center gap-3 rounded-full py-2 pr-4 pl-2 transition-all duration-300 hover:bg-stone-900"
            >
              <span className="relative">
                <IoNotifications aria-hidden="true" className="h-7 w-7" />
                {unreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 text-[10px] leading-none font-bold text-white"
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </span>
              <span className="sr-only text-lg md:not-sr-only">通知</span>
            </Link>
          </li>
          <li className="flex justify-center md:justify-start">
            <Link
              to="/bookmarks"
              className="flex max-w-fit cursor-pointer items-center gap-3 rounded-full py-2 pr-4 pl-2 transition-all duration-300 hover:bg-stone-900"
            >
              <FaBookmark aria-hidden="true" className="h-7 w-7" />
              <span className="sr-only text-lg md:not-sr-only">ブックマーク</span>
            </Link>
          </li>
          <li className="flex justify-center md:justify-start">
            <Link
              to="/profile/$username"
              params={{ username: authUser.username }}
              className="flex max-w-fit cursor-pointer items-center gap-3 rounded-full py-2 pr-4 pl-2 transition-all duration-300 hover:bg-stone-900"
            >
              <FaUser aria-hidden="true" className="h-7 w-7" />
              <span className="sr-only text-lg md:not-sr-only">プロフィール</span>
            </Link>
          </li>
        </ul>

        <div className="mt-auto mb-10 flex flex-col items-center gap-2 rounded-full px-2 py-2 transition-all duration-300 hover:bg-stone-900 md:flex-row">
          <Link
            to="/profile/$username"
            params={{ username: authUser.username }}
            className="flex flex-1 items-center gap-2"
          >
            <Avatar src={authUser.profileImg} className="h-8 w-8" />
            <div className="sr-only md:not-sr-only">
              <p className="w-24 truncate text-sm font-bold">{authUser.fullName}</p>
              <p className="text-sm text-gray-500">@{authUser.username}</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => {
              logout.mutate(undefined, {
                onSuccess: () => void navigate({ to: '/login' }),
                onError: () => {
                  toast.error('ログアウトできませんでした')
                },
              })
            }}
            aria-label="ログアウト"
            className="cursor-pointer p-1"
          >
            <BiLogOut aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  )
}
