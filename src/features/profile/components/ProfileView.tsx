import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import { type ReactNode, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { FaLink } from 'react-icons/fa'
import { FaArrowLeft } from 'react-icons/fa6'
import { IoCalendarOutline } from 'react-icons/io5'
import { MdEdit } from 'react-icons/md'

import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { EditProfileModal } from '@/features/profile/components/EditProfileModal'
import {
  getAuthMeQueryKey,
  getPostsKey,
  getUsersKey,
  useSuspenseAuthMe,
  usePatchUsersMe,
  useSuspenseUsersUsername,
} from '@/hooks'

type SelectedImage = { readonly file: File; readonly preview: string }

/**
 * `/profile/$username` のプロフィールのヘッダー。カバー画像・アイコン・表示名・自己紹介・リンク・利用開始月・
 * フォロー数 / フォロワー数を表示する（人数はそれぞれ `/profile/$username/following` / `/followers` の一覧へのリンク）。
 * ポスト一覧はルートが下に並べる。
 *
 * - **自分のプロフィール**: カバー画像・アイコンにカーソルを当てると編集ボタンが出る。選んだ画像は
 *   その場でプレビューし（Object URL）、「画像を保存」で `usePatchUsersMe()` に送る。
 *   成功・失敗はトーストで知らせる。成功時はプレビューとファイル選択 input を空に戻す（同じ画像を
 *   選び直せるようにするため）。表示名などの編集は {@link EditProfileModal} で行う
 * - **他人のプロフィール**: `renderFollowButton` で受け取ったフォローボタンを表示する（users の feature の
 *   部品なので、ここでは import せず、組み合わせるルートから受け取る）
 *
 * データ: `useSuspenseUsersUsername()` で表示するユーザーを、`useSuspenseAuthMe()` で自分を取り、
 * id を比べて自分のプロフィールかを判定する（どちらもルートの loader / `beforeLoad` で先読み済み）。
 * - 使うキー: `['users', '/users/:username', { param: { username } }]` と `['auth', '/auth/me']`。
 *   loader / `beforeLoad` と同じキーなので待たずに描画できる
 * - 画像の保存に成功すると `getAuthMeQueryKey()`（`['auth', '/auth/me']`）・`getUsersKey()`（`['users']`）・
 *   `getPostsKey()`（`['posts']`）を無効化する。自分のアイコンはサイドバーなど `me` を読む場所にも、
 *   このプロフィール画面にも、ポスト（投稿者の情報が埋め込まれている）にも出るため
 *
 * @example
 * ```tsx
 * // ユーザーを切り替えたときに選択中の画像などを捨てるため、key に username を渡す
 * <ProfileView
 *   key={username}
 *   username={username}
 *   renderFollowButton={(user) => <FollowButton {...user} variant="outline" />}
 * />
 * ```
 */
export function ProfileView({
  username,
  renderFollowButton,
}: {
  /** 表示するユーザーのユーザー名（URL の `$username`） */
  username: string
  /** 他人のプロフィールに出すフォローボタン。表示しているユーザーのユーザー名と、フォロー中かを受け取る */
  renderFollowButton: (user: { username: string; isFollowing: boolean }) => ReactNode
}) {
  const queryClient = useQueryClient()
  const { data: authUser } = useSuspenseAuthMe()
  const { data: user } = useSuspenseUsersUsername({ param: { username } })
  const updateProfile = usePatchUsersMe({
    mutation: {
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: getAuthMeQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getUsersKey() }),
          queryClient.invalidateQueries({ queryKey: getPostsKey() }),
        ]),
    },
  })

  const [coverImg, setCoverImg] = useState<SelectedImage | null>(null)
  const [profileImg, setProfileImg] = useState<SelectedImage | null>(null)
  const coverRef = useRef<HTMLInputElement>(null)
  const profileRef = useRef<HTMLInputElement>(null)

  const isMyProfile = authUser.id === user.id
  const coverSrc = coverImg?.preview ?? user.coverImg

  return (
    <>
      <div className="flex items-center gap-10 px-4 py-2">
        <Link to="/" aria-label="ホームに戻る">
          <FaArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <div className="flex min-w-0 flex-col">
          <p className="truncate text-lg font-bold">{user.fullName}</p>
          <span className="text-sm text-gray-500">@{user.username}</span>
        </div>
      </div>

      <div className="relative">
        {coverSrc !== null ? (
          <img
            src={coverSrc}
            alt="カバー画像"
            onLoad={() => {
              if (coverImg !== null) URL.revokeObjectURL(coverImg.preview)
            }}
            className="h-52 w-full object-cover"
          />
        ) : (
          <div className="h-52 w-full bg-slate-700" />
        )}
        {isMyProfile && (
          <button
            type="button"
            aria-label="カバー画像を変更"
            className="absolute top-2 right-2 rounded-full bg-gray-800/75 p-2 transition hover:bg-gray-700"
            onClick={() => coverRef.current?.click()}
          >
            <MdEdit className="h-5 w-5 text-white" />
          </button>
        )}
        <input
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,image/gif"
          ref={coverRef}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file !== undefined) setCoverImg({ file, preview: URL.createObjectURL(file) })
          }}
        />
        <input
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,image/gif"
          ref={profileRef}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file !== undefined) setProfileImg({ file, preview: URL.createObjectURL(file) })
          }}
        />

        <div className="absolute -bottom-16 left-4">
          <Avatar
            src={profileImg?.preview ?? user.profileImg}
            onLoad={() => {
              if (profileImg !== null) URL.revokeObjectURL(profileImg.preview)
            }}
            className="h-32 w-32 border-4 border-black"
          />
          {isMyProfile && (
            <button
              type="button"
              aria-label="プロフィール画像を変更"
              className="absolute top-5 right-3 rounded-full bg-sky-500 p-1 transition hover:bg-sky-600"
              onClick={() => profileRef.current?.click()}
            >
              <MdEdit className="h-4 w-4 text-white" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 flex justify-end gap-2 px-4">
        {isMyProfile ? (
          <EditProfileModal />
        ) : (
          renderFollowButton({ username: user.username, isFollowing: user.isFollowing })
        )}
        {(coverImg !== null || profileImg !== null) && (
          <Button
            size="sm"
            disabled={updateProfile.isPending}
            onClick={() => {
              updateProfile.mutate(
                {
                  form: {
                    ...(coverImg !== null ? { coverImg: coverImg.file } : {}),
                    ...(profileImg !== null ? { profileImg: profileImg.file } : {}),
                  },
                },
                {
                  onSuccess: () => {
                    setCoverImg(null)
                    setProfileImg(null)
                    // 同じファイルを選び直しても onChange が発火するよう、input の選択状態も空にする
                    if (coverRef.current !== null) coverRef.current.value = ''
                    if (profileRef.current !== null) profileRef.current.value = ''
                    toast.success('プロフィールを更新しました')
                  },
                  onError: () => {
                    toast.error('更新できませんでした')
                  },
                },
              )
            }}
          >
            {updateProfile.isPending ? '更新中...' : '画像を保存'}
          </Button>
        )}
      </div>

      <div className="mt-14 flex flex-col gap-4 px-4">
        <div className="flex flex-col">
          <span className="text-lg font-bold [overflow-wrap:anywhere]">{user.fullName}</span>
          <span className="text-sm text-gray-500">@{user.username}</span>
          {user.bio && <span className="my-1 text-sm [overflow-wrap:anywhere]">{user.bio}</span>}
        </div>

        <div className="flex flex-wrap gap-2">
          {user.link && (
            <div className="flex min-w-0 items-center gap-1">
              <FaLink className="h-3 w-3 shrink-0 text-gray-500" />
              <a
                href={user.link}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 text-sm [overflow-wrap:anywhere] text-sky-500 hover:underline"
              >
                {user.link}
              </a>
            </div>
          )}
          <div className="flex items-center gap-2">
            <IoCalendarOutline className="h-4 w-4 text-gray-500" />
            <span className="text-sm text-gray-500">
              {format(new Date(user.createdAt), 'yyyy年M月から利用しています', { locale: ja })}
            </span>
          </div>
        </div>

        <div className="flex gap-2">
          <Link
            to="/profile/$username/following"
            params={{ username: user.username }}
            className="flex items-center gap-1 hover:underline"
          >
            <span className="text-xs font-bold">{user.followingCount}</span>
            <span className="text-xs text-gray-500">フォロー中</span>
          </Link>
          <Link
            to="/profile/$username/followers"
            params={{ username: user.username }}
            className="flex items-center gap-1 hover:underline"
          >
            <span className="text-xs font-bold">{user.followersCount}</span>
            <span className="text-xs text-gray-500">フォロワー</span>
          </Link>
        </div>
      </div>

      <div className="mt-4 flex w-full border-b border-gray-700">
        <p className="relative flex flex-1 justify-center p-3 font-bold">
          ポスト
          <span className="absolute bottom-0 h-1 w-10 rounded-full bg-sky-500" />
        </p>
      </div>
    </>
  )
}
