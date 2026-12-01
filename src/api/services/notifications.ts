import { and, count, desc, eq, sql } from 'drizzle-orm'
import { Effect } from 'effect'
import * as z from 'zod'

import { DatabaseError } from '@/api/errors'
import { db } from '@/api/infra'
import { notifications, users } from '@/db'

const CreateNotificationInput = z
  .object({
    type: z.enum(['follow']).meta({ description: '通知の種類（follow）。', example: 'follow' }),
    fromId: z.string().meta({
      description: '通知を発生させたユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    toId: z
      .string()
      .meta({ description: '通知の宛先ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: '通知を作成する入力',
    example: {
      type: 'follow',
      fromId: 'tz4a98xxat96iws9zmbrgj3a',
      toId: 'tz4a98xxat96iws9zmbrgj3a',
    },
  })

/**
 * notifications に通知を 1 件挿入する。今の種類は follow（新しくフォローされた）だけ。
 *
 * id は cuid2 で自動発行し、read は false（未読）で始まる。
 * 同じ相手から同じ種類の通知がすでにあれば何もしない（`(fromId, toId, type)` の一意制約と
 * ON CONFLICT DO NOTHING）。フォロー → 解除 → フォローを繰り返しても、通知は 1 件のまま。
 *
 * ```mermaid
 * erDiagram
 *   notifications {
 *     string id PK "通知 ID"
 *     string type "種類（follow）"
 *     boolean read "既読フラグ"
 *     string fromId FK "通知を発生させたユーザー（users.id）"
 *     string toId FK "宛先ユーザー（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（id は JS 側の $defaultFn(cuid2)、read は既定値の false（0）、createdAt は JS 側の
 * 現在時刻を `?` でバインドする）:
 *
 * ```sql
 * INSERT INTO notifications (id, type, read, fromId, toId, createdAt)
 * VALUES (?, ?, ?, ?, ?, ?)
 * ON CONFLICT DO NOTHING
 * ```
 *
 * @param input.type - 通知の種類（follow）
 * @param input.fromId - 通知を発生させたユーザーの ID（フォローした人）
 * @param input.toId - 通知の宛先ユーザーの ID（フォローされた人）
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function createNotification(input: z.infer<typeof CreateNotificationInput>) {
  return Effect.tryPromise({
    try: () => db.insert(notifications).values(input).onConflictDoNothing(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadNotificationsByUserInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '通知の宛先ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    limit: z.number().brand<'Rows'>().meta({ description: '読み込む最大行数。', example: 20 }),
    cursor: z
      .object({ sortAt: z.string(), id: z.string() })
      .readonly()
      .optional()
      .meta({
        description:
          'この位置（前のページの最後の行の並び順の日時と ID）より古い行から読む。省略すると先頭から。',
        example: { sortAt: '2026-01-15T09:30:00.000+00:00', id: 'k9x2m4p7q1r8s3t6u0v5w2y8' },
      }),
  })
  .readonly()
  .meta({
    description: 'ユーザー宛ての通知を読み込む入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', limit: 20 },
  })

/**
 * 閲覧者宛ての通知を、送り主のユーザーと一緒に新しい順で読む（1 ページ分）。
 *
 * notifications を toId で絞り込み、送り主を users と INNER JOIN する。送り主の列は from* として
 * 平らに返るので、makeNotification で入れ子にまとめ直す。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ notifications : "fromId で INNER JOIN（送り主）"
 *   users ||--o{ notifications : "toId = 閲覧者 で絞り込み（宛先）"
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 *   notifications {
 *     string id PK "通知 ID"
 *     string type "種類（follow）"
 *     boolean read "既読フラグ"
 *     string fromId FK "通知を発生させたユーザー（users.id）"
 *     string toId FK "宛先ユーザー（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 取得の形:
 *
 * ```mermaid
 * flowchart TD
 *   N[notifications WHERE toId = userId] --> J{INNER JOIN users ON users.id = fromId}
 *   J --> O[ORDER BY createdAt DESC / cursor より古い行 / limit]
 * ```
 *
 * 発行される SQL（列に別名は付かない。drizzle が select の順に sortAt / fromId / fromUsername / fromFullName /
 * fromProfileImg へ詰め替える）:
 *
 * ```sql
 * SELECT notifications.id, notifications.type, notifications.read, notifications.createdAt,
 *   notifications.createdAt, users.id, users.username, users.fullName, users.profileImg
 * FROM notifications
 * INNER JOIN users ON users.id = notifications.fromId
 * WHERE notifications.toId = ?
 *   AND (notifications.createdAt, notifications.id) < (?, ?) -- cursor があるときだけ
 * ORDER BY notifications.createdAt DESC, notifications.id DESC
 * LIMIT ?
 * ```
 *
 * @param input.userId - 宛先のユーザー ID（ログイン中の閲覧者）
 * @param input.limit - 1 ページの最大件数
 * @param input.cursor - この位置（前のページの最後の行の並び順の日時と ID）より古い行から読む。省略すると先頭から
 * @returns 通知の行（id / type / read / createdAt、並び順のキー sortAt（DB に保存されている createdAt の文字列そのまま）、
 *   送り主の fromId / fromUsername / fromFullName / fromProfileImg）の配列を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readNotificationsByUser(input: z.infer<typeof ReadNotificationsByUserInput>) {
  const { userId, limit, cursor } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: notifications.id,
          type: notifications.type,
          read: notifications.read,
          createdAt: notifications.createdAt,
          sortAt: sql<string>`${notifications.createdAt}`,
          fromId: users.id,
          fromUsername: users.username,
          fromFullName: users.fullName,
          fromProfileImg: users.profileImg,
        })
        .from(notifications)
        .innerJoin(users, eq(users.id, notifications.fromId))
        .where(
          and(
            eq(notifications.toId, userId),
            cursor !== undefined
              ? sql`(${notifications.createdAt}, ${notifications.id}) < (${cursor.sortAt}, ${cursor.id})`
              : undefined,
          ),
        )
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(limit)
        .all(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadUnreadNotificationCountInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '通知の宛先ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: '未読の通知の数を数える入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ユーザー宛ての未読の通知の数を数える（ページに関係なく全件）。サイドバーの未読バッジに使う。
 *
 * ```mermaid
 * erDiagram
 *   notifications {
 *     string id PK "通知 ID"
 *     boolean read "既読フラグ"
 *     string toId FK "宛先ユーザー（users.id）"
 *   }
 * ```
 *
 * 発行される SQL（read は 0 / 1 で保存される）:
 *
 * ```sql
 * SELECT COUNT(*) FROM notifications WHERE toId = ? AND read = ?
 * ```
 *
 * @param input.userId - 宛先のユーザー ID（ログイン中の閲覧者）
 * @returns 未読の通知の数を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readUnreadNotificationCount(
  input: z.infer<typeof ReadUnreadNotificationCountInput>,
) {
  const { userId } = input
  return Effect.tryPromise({
    try: async () => {
      const row = await db
        .select({ count: count() })
        .from(notifications)
        .where(and(eq(notifications.toId, userId), eq(notifications.read, false)))
        .get()
      return row?.count ?? 0
    },
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const DeleteNotificationsByUserInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '通知の宛先ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'ユーザー宛ての通知を削除する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * 閲覧者宛ての通知をすべて削除する（toId で絞り込む）。0 件でもエラーにしない。
 *
 * ```mermaid
 * erDiagram
 *   notifications {
 *     string id PK "通知 ID"
 *     string type "種類（follow）"
 *     boolean read "既読フラグ"
 *     string fromId FK "通知を発生させたユーザー（users.id）"
 *     string toId FK "宛先ユーザー（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * DELETE FROM notifications WHERE toId = ?
 * ```
 *
 * @param input.userId - 宛先のユーザー ID（ログイン中の閲覧者）
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function deleteNotificationsByUser(input: z.infer<typeof DeleteNotificationsByUserInput>) {
  const { userId } = input
  return Effect.tryPromise({
    try: () => db.delete(notifications).where(eq(notifications.toId, userId)),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const UpdateNotificationsReadByUserInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '通知の宛先ユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'ユーザー宛ての通知を既読にする入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * 閲覧者宛ての通知をすべて既読（read = true）にする。0 件でもエラーにしない。
 *
 * ```mermaid
 * erDiagram
 *   notifications {
 *     string id PK "通知 ID"
 *     string type "種類（follow）"
 *     boolean read "既読フラグ"
 *     string fromId FK "通知を発生させたユーザー（users.id）"
 *     string toId FK "宛先ユーザー（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（true は 1 として `?` でバインドする。notifications には updatedAt がないので SET はこの 1 列だけ）:
 *
 * ```sql
 * UPDATE notifications SET read = ? WHERE toId = ?
 * ```
 *
 * @param input.userId - 宛先のユーザー ID（ログイン中の閲覧者）
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function updateNotificationsReadByUser(
  input: z.infer<typeof UpdateNotificationsReadByUserInput>,
) {
  const { userId } = input
  return Effect.tryPromise({
    try: () => db.update(notifications).set({ read: true }).where(eq(notifications.toId, userId)),
    catch: (cause) => new DatabaseError({ cause }),
  })
}
