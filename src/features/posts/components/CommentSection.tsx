import { useQueryClient, useQueryErrorResetBoundary } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Suspense, useId, useState } from 'react'
import toast from 'react-hot-toast'
import { FaTrash } from 'react-icons/fa'
import * as z from 'zod'

import { SubmitButton } from '@/components/SubmitButton'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import {
  getPostsKey,
  useDeletePostsPostIdCommentsCommentId,
  usePostPostsPostIdComments,
  useSuspenseAuthMe,
  useSuspenseInfinitePostsPostIdComments,
} from '@/hooks'
import { ErrorBoundary } from '@/lib/ErrorBoundary'
import { commentsPagination } from '@/utils'

import { formatPostDate } from './postDate'

/** コメントの本文の検証。main.tsp の commentText（前後の空白を除いて 1〜280 文字）と同じ制約にそろえる */
const CommentTextSchema = z
  .string()
  .trim()
  .min(1, { error: 'コメントを入力してください' })
  .max(280, { error: 'コメントは 280 文字以内で入力してください' })

/**
 * ポストの下に開くコメント欄。コメントを書くフォームと、コメントの一覧（{@link CommentList}）を並べる。
 *
 * - **コメントする** — 送信が成功したら入力を空にし、`getPostsKey()`（`['posts']`）を無効化する。
 *   コメント一覧のキー（`['posts', '/posts/:postId/comments', …]`）も先頭が `'posts'` なので一緒に取り直され、
 *   ポストのコメント数も新しい値になる
 * - 一覧の読み込み中はスピナー、失敗したら「もう一度読み込む」を出す（このコメント欄の中だけで扱い、
 *   タイムライン全体は巻き込まない）
 *
 * @example
 * ```tsx
 * {commentsOpen && <CommentSection postId={post.id} />}
 * ```
 */
export function CommentSection({
  postId,
}: {
  /** コメントを表示・投稿するポストの ID */
  postId: string
}) {
  const queryClient = useQueryClient()
  const createComment = usePostPostsPostIdComments({
    mutation: { onSuccess: () => queryClient.invalidateQueries({ queryKey: getPostsKey() }) },
  })
  const [text, setText] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const { reset } = useQueryErrorResetBoundary()
  const textId = useId()
  const parsed = CommentTextSchema.safeParse(text)
  // 空のときは「入力してください」を出さない（送信ボタンを押せなくするだけ）
  const issues = text === '' ? [] : (parsed.error?.issues ?? [])

  return (
    <section
      aria-label="コメント"
      className="mt-3 flex flex-col gap-3 border-t border-gray-700 pt-3"
    >
      <form
        className="flex flex-col gap-2"
        action={async () => {
          if (!parsed.success) return
          try {
            await createComment.mutateAsync({ param: { postId }, json: { text: parsed.data } })
            setText('')
            toast.success('コメントしました')
          } catch {
            toast.error('コメントできませんでした')
          }
        }}
      >
        <label htmlFor={textId} className="sr-only">
          コメントの本文
        </label>
        <textarea
          id={textId}
          rows={2}
          className="w-full resize-none rounded border border-gray-700 bg-transparent p-2 outline-none focus:border-sky-500"
          placeholder="コメントを書く"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
        />
        {issues.map((issue) => (
          <p key={issue.message} className="text-sm text-red-500">
            {issue.message}
          </p>
        ))}
        <div className="flex justify-end">
          <SubmitButton
            size="sm"
            pending={createComment.isPending}
            pendingText="送信中..."
            disabled={!parsed.success}
          >
            コメントする
          </SubmitButton>
        </div>
      </form>

      <ErrorBoundary
        resetKey={`${postId}:${retryCount}`}
        fallback={
          <div className="flex flex-col items-center gap-2" role="alert">
            <p className="text-sm text-red-500">コメントを読み込めませんでした</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                reset()
                setRetryCount((count) => count + 1)
              }}
            >
              もう一度読み込む
            </Button>
          </div>
        }
      >
        <Suspense
          fallback={
            <div className="flex justify-center p-2">
              <Spinner size="sm" />
            </div>
          }
        >
          <CommentList postId={postId} />
        </Suspense>
      </ErrorBoundary>
    </section>
  )
}

/**
 * ポストへのコメントを新しい順に表示する。末尾の「さらに表示」で次のページを読み込む。
 *
 * `useSuspenseInfinitePostsPostIdComments({ param: { postId }, query: {} }, commentsPagination)` で取得するので、
 * 読み込み中・失敗は親の {@link CommentSection}（`Suspense` / `ErrorBoundary`）が扱う。
 * 自分のコメントにはゴミ箱ボタンを出し、押すとすぐに削除する（コメントは短く、書き直せばよいので確認は挟まない）。
 * 削除が成功したら `['posts']` を無効化して、一覧とポストのコメント数を取り直す。
 *
 * @param postId - コメントを表示するポストの ID
 */
function CommentList({ postId }: { postId: string }) {
  const queryClient = useQueryClient()
  const { data: authUser } = useSuspenseAuthMe()
  const { data, dataUpdatedAt, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useSuspenseInfinitePostsPostIdComments({ param: { postId }, query: {} }, commentsPagination)
  const deleteComment = useDeletePostsPostIdCommentsCommentId({
    mutation: { onSuccess: () => queryClient.invalidateQueries({ queryKey: getPostsKey() }) },
  })
  const comments = data.pages.flatMap((page) => page.items)
  const now = new Date(dataUpdatedAt)

  if (comments.length === 0) {
    return <p className="text-center text-sm text-gray-500">まだコメントはありません</p>
  }

  return (
    <div className="flex flex-col">
      <ul className="flex flex-col gap-3">
        {comments.map((comment) => (
          <li key={comment.id} className="flex items-start gap-2">
            <Link
              to="/profile/$username"
              params={{ username: comment.author.username }}
              className="shrink-0"
            >
              <Avatar
                src={comment.author.profileImg}
                alt={`${comment.author.fullName}のアイコン`}
                className="h-8 w-8"
              />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <Link
                  to="/profile/$username"
                  params={{ username: comment.author.username }}
                  className="min-w-0 truncate font-bold"
                >
                  {comment.author.fullName}
                </Link>
                <span className="flex min-w-0 gap-1 whitespace-nowrap text-gray-500">
                  <span className="min-w-0 truncate">@{comment.author.username}</span>
                  <span>·</span>
                  <time dateTime={comment.createdAt}>{formatPostDate(comment.createdAt, now)}</time>
                </span>
                {comment.author.id === authUser.id && (
                  <button
                    type="button"
                    className="ml-auto cursor-pointer"
                    aria-label="コメントを削除"
                    disabled={deleteComment.isPending}
                    onClick={() => {
                      deleteComment
                        .mutateAsync({ param: { postId, commentId: comment.id } })
                        .then(() => toast.success('コメントを削除しました'))
                        .catch(() => toast.error('コメントを削除できませんでした'))
                    }}
                  >
                    <FaTrash className="h-3 w-3 hover:text-red-500" />
                  </button>
                )}
              </div>
              <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">{comment.text}</p>
            </div>
          </li>
        ))}
      </ul>
      {hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          className="mt-3 self-center"
          disabled={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {isFetchingNextPage ? '読み込み中...' : 'さらに表示'}
        </Button>
      )}
    </div>
  )
}
