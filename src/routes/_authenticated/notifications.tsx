import { createFileRoute } from '@tanstack/react-router'
import { parseResponse } from 'hono/client'

import { Spinner } from '@/components/ui/Spinner'
import {
  NotificationList,
  notificationsPagination,
} from '@/features/notifications/components/NotificationList'
import { getNotificationsInfiniteQueryOptions, getNotificationsKey } from '@/hooks'
import { client } from '@/lib'

/**
 * `/notifications` — 通知一覧（{@link NotificationList}）を表示する。ログインが必要（`_authenticated` 配下）。
 *
 * `loader` で通知一覧の 1 ページ目を先読みし、その間は `pendingComponent` のスピナーを表示する。
 * 画面を開くと `NotificationList` が全件を既読にする。
 *
 * - 使うキー: `['notifications', '/notifications', 'infinite', { query: {} }]`。`NotificationList` の
 *   `useSuspenseInfiniteNotifications({ query: {} }, notificationsPagination)` と同じなので、
 *   初回描画はキャッシュヒットになる
 * - `staleTime: 'static'`: キャッシュがあれば loader では取り直さない。既読・削除のあとは
 *   `['notifications']` の無効化で取り直す
 */
export const Route = createFileRoute('/_authenticated/notifications')({
  head: () => ({ meta: [{ title: '通知 / X クローン' }] }),
  loader: ({ context }) =>
    context.queryClient.infiniteQuery({
      ...getNotificationsInfiniteQueryOptions({ query: {} }, notificationsPagination),
      staleTime: 'static',
    }),
  pendingComponent: () => (
    <div className="flex min-h-screen min-w-0 flex-[4_4_0] items-center justify-center border-r border-gray-700">
      <Spinner size="lg" />
    </div>
  ),
  onEnter: ({ context }) => {
    parseResponse(client.notifications.read.$post())
      .then(() => context.queryClient.invalidateQueries({ queryKey: getNotificationsKey() }))
      .catch(() => undefined)
  },
  onStay: ({ context }) => {
    parseResponse(client.notifications.read.$post())
      .then(() => context.queryClient.invalidateQueries({ queryKey: getNotificationsKey() }))
      .catch(() => undefined)
  },
  component: NotificationList,
})
