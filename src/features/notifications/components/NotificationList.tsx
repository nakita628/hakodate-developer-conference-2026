import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { FaAt, FaTrash, FaUser } from 'react-icons/fa'

import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import {
  getNotificationsKey,
  useDeleteNotifications,
  useSuspenseInfiniteNotifications,
} from '@/hooks'

/** `GET /api/notifications` に渡す引数（`{ query: { cursor, rows } }`）の型 */
type NotificationsRequestArgs = Parameters<typeof useSuspenseInfiniteNotifications>[0]

/**
 * 通知一覧のページ送り設定（カーソル方式）。ルートの loader（先読み）とコンポーネント（描画）で
 * 同じ設定を使い、同じクエリキー（`['notifications', '/notifications', 'infinite', { query: {} }]`）を
 * 共有する。ここで足す `cursor` はキーに入らない（ページは 1 つのキャッシュの `pages` に積まれる）。
 *
 * 次のページは、前のレスポンスの `nextCursor`（そのページの最後の通知の位置）から取る。
 * `nextCursor` が null なら最終ページ。
 *
 * @example
 * ```ts
 * useSuspenseInfiniteNotifications({ query: {} }, notificationsPagination)
 * ```
 */
export const notificationsPagination = {
  /** 最初のページはカーソルなし（先頭から） */
  initialPageParam: null,
  /** 次のページのカーソルを返す。null ならもう次はない */
  getNextPageParam(lastPage: { nextCursor: string | null }) {
    return lastPage.nextCursor
  },
  /** 元のリクエスト引数の `query` にカーソルを足して、そのページを取るための引数にする */
  getRequestArgs(args: NotificationsRequestArgs, pageParam: unknown) {
    return typeof pageParam === 'string'
      ? { ...args, query: { ...args.query, cursor: pageParam } }
      : args
  },
} as const

/**
 * `/notifications` の通知一覧。「〜さんにフォローされました」と「〜さんにメンションされました」
 * （メンションされたポストの本文を 2 行まで添える）を新しい順に並べ、各行から相手のプロフィールへ移動できる。
 * 0 件なら「通知はありません」を表示する。
 *
 * - データ: `useSuspenseInfiniteNotifications({ query: {} }, notificationsPagination)`（`GET /api/notifications`）。
 *   キーは `['notifications', '/notifications', 'infinite', { query: {} }]` で、ルートの loader と同じなので
 *   1 ページ目はキャッシュヒットになる。次のページがあれば末尾の「さらに表示」で続きを読み込む
 * - 開いたとき: ルートの `onEnter`（`routes/_authenticated/notifications.tsx`）が
 *   `POST /api/notifications/read` で全件を既読にする（このコンポーネントでは何もしない）
 * - 右上の「すべての通知を削除」ボタン: 確認ダイアログで「削除」を押すと `useDeleteNotifications()`
 *   （`DELETE /api/notifications`）で全件を削除し、結果をトースト表示する
 * - 既読化も削除も、成功したら `getNotificationsKey()`（`['notifications']`）を無効化する。この一覧と
 *   サイドバーの未読バッジ（`['notifications', '/notifications', { query: { rows: 1 } }]`）は
 *   どちらも `['notifications']` で始まるので、1 回の無効化でまとめて取り直される
 *
 * ```mermaid
 * sequenceDiagram
 *   participant R as ルートの onEnter
 *   participant API as POST /api/notifications/read
 *   participant QC as QueryClient
 *   participant SB as Sidebar（未読バッジ）
 *   R->>API: /notifications に入ったとき
 *   API-->>R: 204
 *   R->>QC: invalidateQueries(getNotificationsKey())
 *   QC-->>SB: 再取得した unreadCount（0）→ バッジが消える
 * ```
 */
export function NotificationList() {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } =
    useSuspenseInfiniteNotifications({ query: {} }, notificationsPagination)
  const notifications = data.pages.flatMap((page) => page.items)
  const queryClient = useQueryClient()
  const clear = useDeleteNotifications({
    mutation: {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getNotificationsKey() }),
    },
  })
  const [confirmOpen, setConfirmOpen] = useState(false)

  return (
    <div className="min-h-screen min-w-0 flex-[4_4_0] border-r border-gray-700">
      <div className="flex items-center justify-between border-b border-gray-700 p-4">
        <p className="font-bold">通知</p>
        {notifications.length > 0 && (
          <button
            type="button"
            aria-label="すべての通知を削除"
            onClick={() => {
              setConfirmOpen(true)
            }}
            className="cursor-pointer p-1"
          >
            <FaTrash aria-hidden="true" className="h-4 w-4 hover:text-red-500" />
          </button>
        )}
        <Modal
          open={confirmOpen}
          onClose={() => {
            setConfirmOpen(false)
          }}
          title="すべての通知を削除しますか？"
        >
          <p className="text-sm text-gray-500">この操作は取り消せません。</p>
          <div className="mt-6 flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setConfirmOpen(false)
              }}
            >
              キャンセル
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setConfirmOpen(false)
                clear.mutate(undefined, {
                  onSuccess: () => {
                    toast.success('すべての通知を削除しました')
                  },
                  onError: () => {
                    toast.error('削除できませんでした')
                  },
                })
              }}
            >
              削除
            </Button>
          </div>
        </Modal>
      </div>

      {notifications.length === 0 && (
        <div className="p-4 text-center font-bold">通知はありません 🤔</div>
      )}

      <ul>
        {notifications.map((n) => (
          <li key={n.id} className="flex items-center gap-2 border-b border-gray-700 p-4">
            {n.type === 'mention' ? (
              <FaAt aria-hidden="true" className="h-7 w-7 shrink-0 text-sky-500" />
            ) : (
              <FaUser aria-hidden="true" className="h-7 w-7 shrink-0 text-sky-500" />
            )}
            <Link
              to="/profile/$username"
              params={{ username: n.from.username }}
              className="flex min-w-0 items-center gap-2"
            >
              <Avatar src={n.from.profileImg} className="h-8 w-8 shrink-0" />
              <div className="flex min-w-0 flex-col">
                <div className="flex gap-1">
                  <span className="font-bold">@{n.from.username}</span>
                  <span>
                    {n.type === 'mention'
                      ? 'さんにメンションされました'
                      : 'さんにフォローされました'}
                  </span>
                </div>
                {n.post?.text !== undefined && (
                  <p className="line-clamp-2 text-sm [overflow-wrap:anywhere] text-gray-500">
                    {n.post.text}
                  </p>
                )}
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {hasNextPage && (
        <div className="flex flex-col items-center gap-2 p-4">
          {isFetchNextPageError && !isFetchingNextPage && (
            <p className="text-sm text-gray-500" role="alert">
              通知を読み込めませんでした
            </p>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          >
            {isFetchingNextPage && '読み込み中...'}
            {!isFetchingNextPage && (isFetchNextPageError ? 'もう一度読み込む' : 'さらに表示')}
          </Button>
        </div>
      )}
    </div>
  )
}
