import { Effect } from 'effect'
import * as z from 'zod'

import * as CursorDomain from '@/api/domain'
import * as NotificationDomain from '@/api/domain'
import * as NotificationService from '@/api/services'

const ReadNotificationsInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '対象ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    cursor: z.string().brand<'Cursor'>().optional().meta({
      description: '前のページのレスポンスの nextCursor。省略すると先頭から。',
      example: '2026-01-15T09:30:00.000+00:00_k9x2m4p7q1r8s3t6u0v5w2y8',
    }),
    rows: z.number().brand<'Rows'>().meta({ description: '1 ページあたりの件数。', example: 20 }),
  })
  .readonly()
  .meta({
    description: '通知一覧を読み込む入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', rows: 20 },
  })

/**
 * ログイン中ユーザー宛ての通知を 1 ページ分読み込み、未読の数と次のページのカーソルを付けて返す。
 *
 * 次のページのカーソルは、1 ページ分ちょうど取れたときだけ作る（それより少なければ、もう次はない）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readNotifications
 *   participant S as NotificationService (D1)
 *   Note over U: cursor を parseCursor で読む（形は入口で確かめ済み）
 *   par 並行
 *     U->>S: readNotificationsByUser（cursor より古い通知を rows 件）
 *   and
 *     U->>S: readUnreadNotificationCount
 *   end
 *   Note over U: makeNotification で 1 件ずつ整形し、makeNextCursor で次のカーソルを作る
 * ```
 *
 * @param input.userId - 通知の宛先 = ログイン中ユーザー
 * @param input.cursor - 前のページの nextCursor。任意
 * @param input.rows - 1 ページの件数
 * @returns `{ items, nextCursor, unreadCount }`。items は整形済みの通知（新しい順）、nextCursor は次のページの
 *   カーソル（もうなければ null）、unreadCount は未読の通知の数
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readNotifications(input: z.infer<typeof ReadNotificationsInput>) {
  return Effect.gen(function* () {
    const { userId, cursor, rows: limit } = input
    const { rawNotifications, unreadCount } = yield* Effect.all(
      {
        rawNotifications: NotificationService.readNotificationsByUser({
          userId,
          limit,
          cursor: cursor === undefined ? undefined : CursorDomain.parseCursor({ cursor }),
        }),
        unreadCount: NotificationService.readUnreadNotificationCount({ userId }),
      },
      { concurrency: 'unbounded' },
    )
    return {
      items: rawNotifications.map((row) => NotificationDomain.makeNotification(row)),
      nextCursor: CursorDomain.makeNextCursor({ rows: rawNotifications, limit }),
      unreadCount,
    } as const
  })
}

const DeleteNotificationsInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '対象ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: '通知をすべて削除する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ログイン中ユーザー宛ての通知をすべて削除する。処理は service にそのまま任せる。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteNotifications
 *   participant S as NotificationService (D1)
 *   U->>S: deleteNotificationsByUser
 *   S-->>U: D1 の実行メタデータ
 * ```
 *
 * @param input.userId - 通知の宛先 = ログイン中ユーザー
 * @returns D1 の実行メタデータ（handler では使わず 204 を返す）
 * @throws DatabaseError D1 の削除に失敗したとき（→ 503）
 */
export function deleteNotifications(input: z.infer<typeof DeleteNotificationsInput>) {
  return NotificationService.deleteNotificationsByUser({ userId: input.userId })
}

const UpdateNotificationsReadInput = z
  .object({
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '対象ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: '通知をすべて既読にする入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ログイン中ユーザー宛ての通知をすべて既読にする。処理は service にそのまま任せる。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as updateNotificationsRead
 *   participant S as NotificationService (D1)
 *   U->>S: updateNotificationsReadByUser（read = true）
 *   S-->>U: D1 の実行メタデータ
 * ```
 *
 * @param input.userId - 通知の宛先 = ログイン中ユーザー
 * @returns D1 の実行メタデータ（handler では使わず 204 を返す）
 * @throws DatabaseError D1 の更新に失敗したとき（→ 503）
 */
export function updateNotificationsRead(input: z.infer<typeof UpdateNotificationsReadInput>) {
  return NotificationService.updateNotificationsReadByUser({ userId: input.userId })
}
