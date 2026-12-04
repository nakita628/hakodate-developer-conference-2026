import { type InfiniteData, keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { EmojiClickData } from 'emoji-picker-react'
import { lazy, Suspense, useDeferredValue, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import toast from 'react-hot-toast'
import { BsEmojiSmileFill } from 'react-icons/bs'
import { CiImageOn } from 'react-icons/ci'
import { IoCloseSharp } from 'react-icons/io5'

import { SubmitButton } from '@/components/SubmitButton'
import { Avatar } from '@/components/ui/Avatar'
import {
  getPostsInfiniteQueryKey,
  getPostsKey,
  usePostPosts,
  useSuspenseAuthMe,
  useUsers,
} from '@/hooks'

import { MENTION_RE, MentionSuggestions } from './MentionSuggestions'

const MAX_TEXT_LENGTH = 280
const MAX_MENTIONS = 10

/**
 * 本文に書かれたメンション（`@ユーザー名`）の人数を数える。同じユーザーは 1 人と数え、大文字・小文字は区別しない。
 * 実在しないユーザー名も数える（サーバーの入口の検証と同じ数え方）。
 *
 * @param text - 入力欄の本文
 * @returns メンションの人数
 *
 * @example
 * ```ts
 * readMentionCount('@alice @Bob @ALICE mail@example.com') // => 2
 * ```
 */
function readMentionCount(text: string) {
  return new Set(Array.from(text.matchAll(MENTION_RE), (match) => (match[1] ?? '').toLowerCase()))
    .size
}

/**
 * 入力中のメンション（カーソルの直前にある、書きかけの `@ユーザー名`）を読み取る。
 *
 * `@` の直前が英数字・アンダースコア・`@`・`/`・`.` のもの（メールアドレスや URL の一部）は、サーバーも
 * メンションとして扱わないので読まない。`@` の直後からカーソルまでが、英数字とアンダースコア 15 文字以内で
 * あること。
 *
 * @param text - 入力欄の本文
 * @param caret - カーソルの位置（`selectionStart`）
 * @returns `@` の位置（`start`）と、`@` のあとに打った文字（`query`。まだ打っていなければ空文字）。
 *   カーソルがメンションの途中になければ null
 *
 * @example
 * ```ts
 * readMentionQuery('こんにちは @al', 10) // => { start: 6, query: 'al' }
 * readMentionQuery('mail@ex', 7) // => null
 * ```
 */
function readMentionQuery(text: string, caret: number) {
  const match = /(?<![A-Za-z0-9_@/.])@([A-Za-z0-9_]{0,15})$/u.exec(text.slice(0, caret))
  if (match === null) return null
  return { start: match.index, query: match[1] ?? '' } as const
}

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
 * - 成功時: 返ってきたポストを「おすすめ」と自分のプロフィールの一覧の先頭にすぐ入れる（`setQueryData`）。
 *   入力欄と画像をクリアして「ポストしました」をトースト表示し、`getPostsKey()`（`['posts']`）を
 *   無効化する。`['posts']` で始まるキー（`{ feed: 'all' }`・`{ feed: 'following' }`・`{ author }` の
 *   各一覧）がすべて古い扱いになり、画面に出ているものはすぐ取り直される
 * - 失敗時: 入力はそのまま残し、「ポストできませんでした」をトースト表示する
 * - 本文も画像もないときは送信しない。送信中のボタン表示は `createPost.isPending` で切り替える
 * - メンションの補完: 本文に `@` と文字を打つと、`useUsers({ query: { q } })`（`GET /api/users?q=`。
 *   キーは `['users', '/users', { query: { q } }]`）で、ユーザー名の先頭が一致するユーザーを入力欄の下に出す。
 *   ↑ ↓ で選び、Enter か Tab（またはクリック）で `@ユーザー名 ` に置き換える。Escape で閉じる。
 *   打つたびに通信が走らないよう、検索語は `useDeferredValue` で遅らせ、同じ検索語の結果は 1 分間キャッシュを使う。
 *   次の結果が届くまでは前の候補を出したままにする（`keepPreviousData`）。日本語入力の変換中のキーは補完に使わない
 * - メンション（`@ユーザー名`）が {@link MAX_MENTIONS} 人を超えたら、同じように入力欄の下にエラーを出し、送信しない
 *   （同じユーザーは 1 人と数える。サーバーも同じ数え方で 422 にする）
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
    mutation: {
      onSuccess: (post) => {
        // 取り直しを待たずに、返ってきたポストを「おすすめ」と自分のプロフィールの一覧の先頭に入れる
        for (const query of [{ feed: 'all' }, { author: authUser.username }] as const) {
          queryClient.setQueryData<
            InfiniteData<{ items: (typeof post)[]; nextCursor: string | null }>
          >(getPostsInfiniteQueryKey({ query }), (old) =>
            old === undefined
              ? undefined
              : {
                  ...old,
                  pages: old.pages.map((page, index) =>
                    index === 0 ? { ...page, items: [post, ...page.items] } : page,
                  ),
                },
          )
        }
        return queryClient.invalidateQueries({ queryKey: getPostsKey() })
      },
    },
  })
  const [text, setText] = useState('')
  const [img, setImg] = useState<{ readonly file: File; readonly preview: string } | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const imgRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const textId = useId()
  const mentionListId = useId()
  const isTooLong = text.trim().length > MAX_TEXT_LENGTH
  const hasTooManyMentions = readMentionCount(text) > MAX_MENTIONS

  // 入力中のメンション（カーソルの直前の `@al`）。Escape で閉じたものは、`@` の位置で覚えておいて出さない
  const [caret, setCaret] = useState(0)
  const [dismissedStart, setDismissedStart] = useState<number | null>(null)
  const [active, setActive] = useState<{ readonly query: string; readonly index: number }>({
    query: '',
    index: 0,
  })
  const mention = readMentionQuery(text, caret)
  const mentionQuery = mention !== null && mention.start !== dismissedStart ? mention.query : ''
  const deferredQuery = useDeferredValue(mentionQuery)
  const { data: candidates = [] } = useUsers(
    { query: { q: deferredQuery } },
    {
      query: {
        enabled: deferredQuery !== '',
        staleTime: 1000 * 60,
        placeholderData: keepPreviousData,
        retry: false,
      },
    },
  )
  const mentionOpen = mention !== null && mentionQuery !== '' && candidates.length > 0
  const activeIndex =
    active.query === mentionQuery ? Math.min(active.index, candidates.length - 1) : 0

  /** 入力中の `@al` を `@ユーザー名 ` に置き換え、カーソルをその直後に置く */
  function selectMention(username: string) {
    if (mention === null) return
    const before = `${text.slice(0, mention.start)}@${username} `
    // 値を書き換えるとカーソルは末尾へ飛ぶので、先に描画を済ませてから置き直す
    flushSync(() => {
      setText(before + text.slice(caret))
      setCaret(before.length)
    })
    textRef.current?.setSelectionRange(before.length, before.length)
  }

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
          if ((!hasText && img === null) || isTooLong || hasTooManyMentions) return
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
        <div className="relative">
          <textarea
            id={textId}
            ref={textRef}
            aria-autocomplete="list"
            aria-controls={mentionOpen ? mentionListId : undefined}
            aria-activedescendant={mentionOpen ? `${mentionListId}-${activeIndex}` : undefined}
            className="w-full resize-none border-none bg-transparent text-lg outline-none"
            placeholder="いまどうしてる？"
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setCaret(event.target.selectionStart)
              setDismissedStart(null)
            }}
            onSelect={(event) => {
              setCaret(event.currentTarget.selectionStart)
            }}
            onKeyDown={(event) => {
              if (!mentionOpen || event.nativeEvent.isComposing) return
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                const step = event.key === 'ArrowDown' ? 1 : -1
                setActive({
                  query: mentionQuery,
                  index: (activeIndex + step + candidates.length) % candidates.length,
                })
                return
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                const candidate = candidates[activeIndex]
                if (candidate === undefined) return
                event.preventDefault()
                selectMention(candidate.username)
                return
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                setDismissedStart(mention.start)
              }
            }}
          />
          {mentionOpen && (
            <MentionSuggestions
              id={mentionListId}
              users={candidates}
              activeIndex={activeIndex}
              onSelect={selectMention}
            />
          )}
        </div>
        {hasTooManyMentions && (
          <p className="text-sm text-red-500">メンションは {MAX_MENTIONS} 人までにしてください</p>
        )}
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
                          setCaret(text.length + emojiData.emoji.length)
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
          <SubmitButton
            size="sm"
            pendingText="ポスト中..."
            pending={createPost.isPending}
            disabled={isTooLong || hasTooManyMentions}
          >
            ポストする
          </SubmitButton>
        </div>
      </form>
    </div>
  )
}
