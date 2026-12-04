import { createFileRoute } from '@tanstack/react-router'
import { parseResponse } from 'hono/client'

import { PageSpinner } from '@/components/PageSpinner'
import { NotificationList } from '@/features/notifications/components/NotificationList'
import { getNotificationsInfiniteQueryOptions, getNotificationsKey } from '@/hooks'
import { client } from '@/lib'
import { notificationsPagination } from '@/utils'

/**
 * `/notifications` — 通知一覧（{@link NotificationList}）を表示する。ログインが必要（`_authenticated` 配下）。
 *
 * `loader` で通知一覧の 1 ページ目を先読みし、長引くと `pendingComponent` のスピナー（`PageSpinner`）を表示する。
 * 画面に入ったとき（`onEnter`）と、画面にいるままもう一度開いたとき（`onStay`）に、全件を既読にして
 * （`POST /api/notifications/read`）一覧を取り直す。既読にできなくても表示には関わらないので、失敗は無視する。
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
  pendingComponent: PageSpinner,
  component: NotificationList,
})
