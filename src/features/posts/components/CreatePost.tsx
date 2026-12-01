import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { EmojiClickData } from 'emoji-picker-react'
import { lazy, Suspense, useId, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { BsEmojiSmileFill } from 'react-icons/bs'
import { CiImageOn } from 'react-icons/ci'
import { IoCloseSharp } from 'react-icons/io5'

import { Avatar } from '@/components/ui/Avatar'
import { SubmitButton } from '@/components/ui/SubmitButton'
import { getPostsKey, usePostPosts, useSuspenseAuthMe } from '@/hooks'

const MAX_TEXT_LENGTH = 280

const EmojiPicker = lazy(async () => {
  const { default: Picker, Theme } = await import('emoji-picker-react')
  return {
    default: (props: { onEmojiClick: (value: EmojiClickData) => void }) => (
      <Picker theme={Theme.DARK} onEmojiClick={props.onEmojiClick} />
    ),
  }
})

/**
 * タイムライン上部のポスト作成フォーム。本文の入力・画像の添付（1 枚）・絵文字の挿入ができる。
 *
 * - データ: `useSuspenseAuthMe()`（`['auth', '/auth/me']`。先読み済み）で自分のアイコンを、`usePostPosts()` で
 *   ポストを作成する
 * - 成功時: 入力欄と画像をクリアして「ポストしました」をトースト表示し、`getPostsKey()`（`['posts']`）を
 *   無効化する。`['posts']` で始まるキー（`{ feed: 'all' }`・`{ feed: 'following' }`・`{ author }` の
 *   各一覧）がすべて古い扱いになり、画面に出ているものはすぐ取り直される
 * - 失敗時: 入力はそのまま残し、「ポストできませんでした」をトースト表示する
 * - 本文も画像もないときは送信しない。送信中のボタン表示は `<form action>` の `useFormStatus()` に任せる
 * - 本文が {@link MAX_TEXT_LENGTH} 文字（前後の空白を除く）を超えたら入力欄の下にエラーを出し、送信しない。
 *   サーバーも同じ上限で弾くが、送ってから失敗のトーストを見せるより入力中に気づけるほうがよいため
 *
 * ```mermaid
 * sequenceDiagram
 *   actor User as ユーザー
 *   participant CP as CreatePost
 *   participant API as POST /api/posts
 *   participant QC as QueryClient
 *   User->>CP: 本文 / 画像を入力して「ポストする」
 *   CP->>API: usePostPosts.mutateAsync({ form: { text?, img? } })
 *   alt 成功
 *     API-->>CP: 201
 *     CP->>QC: invalidateQueries(getPostsKey())
 *     CP-->>User: 入力をクリア + toast「ポストしました」
 *   else 失敗
 *     API-->>CP: 4xx / 5xx
 *     CP-->>User: toast「ポストできませんでした」（入力は残る）
 *   end
 * ```
 */
export function CreatePost() {
  const queryClient = useQueryClient()
  const { data: authUser } = useSuspenseAuthMe()
  const createPost = usePostPosts({
    mutation: { onSuccess: () => queryClient.invalidateQueries({ queryKey: getPostsKey() }) },
  })
  const [text, setText] = useState('')
  const [img, setImg] = useState<{ readonly file: File; readonly preview: string } | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const imgRef = useRef<HTMLInputElement>(null)
  const textId = useId()
  const isTooLong = text.trim().length > MAX_TEXT_LENGTH

  return (
    <div className="flex items-start gap-4 border-b border-gray-700 p-4">
      <Link
        to="/profile/$username"
        params={{ username: authUser.username }}
        aria-label="自分のプロフィール"
        className="shrink-0"
      >
        <Avatar src={authUser.profileImg} className="h-10 w-10" />
      </Link>
      <form
        className="flex w-full flex-col gap-2"
        action={async () => {
          const hasText = text.trim() !== ''
          if ((!hasText && img === null) || isTooLong) return
          try {
            await createPost.mutateAsync({
              form: {
                ...(hasText ? { text } : {}),
                ...(img !== null ? { img: img.file } : {}),
              },
            })
            setText('')
            setImg(null)
            if (imgRef.current !== null) imgRef.current.value = ''
            toast.success('ポストしました')
          } catch {
            toast.error('ポストできませんでした')
          }
        }}
      >
        <label htmlFor={textId} className="sr-only">
          ポストの本文
        </label>
        <textarea
          id={textId}
          className="w-full resize-none border-none bg-transparent text-lg outline-none"
          placeholder="いまどうしてる？"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
        />
        {isTooLong && (
          <p className="text-sm text-red-500">
            本文は {MAX_TEXT_LENGTH} 文字以内で入力してください
          </p>
        )}
        {img !== null && (
          <div className="relative mx-auto w-72">
            <button
              type="button"
              aria-label="画像を削除"
              className="absolute top-1 right-1 rounded-full bg-gray-800 p-1"
              onClick={() => {
                setImg(null)
                if (imgRef.current !== null) imgRef.current.value = ''
              }}
            >
              <IoCloseSharp className="h-4 w-4 text-white" />
            </button>
            <img
              src={img.preview}
              alt=""
              onLoad={() => {
                URL.revokeObjectURL(img.preview)
              }}
              className="mx-auto h-72 w-full rounded object-contain"
            />
          </div>
        )}

        <div className="flex items-center justify-between border-t border-gray-700 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="画像を追加"
              className="flex"
              onClick={() => imgRef.current?.click()}
            >
              <CiImageOn className="h-6 w-6 cursor-pointer text-sky-500" />
            </button>
            {/* Escape で閉じる。キーの入力はフォーカスのある要素（開閉ボタンかピッカーの中）から祖先へ伝わるので、
                両方を囲むこの要素で受け取る */}
            <div
              className="relative"
              role="presentation"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setEmojiOpen(false)
              }}
            >
              <button
                type="button"
                aria-label="絵文字を追加"
                className="flex"
                onClick={() => {
                  setEmojiOpen((v) => !v)
                }}
              >
                <BsEmojiSmileFill className="h-6 w-6 cursor-pointer text-sky-500" />
              </button>
              {emojiOpen && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    role="presentation"
                    onClick={() => {
                      setEmojiOpen(false)
                    }}
                  />
                  <div className="absolute z-20 mt-2 h-[450px] w-[350px]">
                    <Suspense
                      fallback={
                        <div className="h-full w-full rounded-lg border border-gray-700 bg-black" />
                      }
                    >
                      <EmojiPicker
                        onEmojiClick={(emojiData) => {
                          setText((t) => t + emojiData.emoji)
                        }}
                      />
                    </Suspense>
                  </div>
                </>
              )}
            </div>
          </div>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            ref={imgRef}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              if (file !== undefined) setImg({ file, preview: URL.createObjectURL(file) })
            }}
          />
          <SubmitButton size="sm" pendingText="ポスト中..." disabled={isTooLong}>
            ポストする
          </SubmitButton>
        </div>
      </form>
    </div>
  )
}
