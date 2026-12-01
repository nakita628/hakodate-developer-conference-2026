import * as z from 'zod'

import * as UserDomain from './user'

const MakeNotificationInput = z
  .object({
    id: z.string().meta({ description: '対象の通知 ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    type: z.enum(['follow']).meta({ description: '通知の種類（follow）。', example: 'follow' }),
    read: z.boolean().meta({ description: '既読フラグ。', example: true }),
    createdAt: z.date().meta({ description: '作成日時。', example: '2026-01-15T09:30:00.000Z' }),
    fromId: z.string().meta({
      description: '通知を発生させたユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    fromUsername: z
      .string()
      .meta({ description: '通知を発生させたユーザーのユーザー名。', example: 'alice' }),
    fromFullName: z
      .string()
      .meta({ description: '通知を発生させたユーザーの表示名。', example: 'Alice' }),
    fromProfileImg: z.string().nullable().meta({
      description: '通知を発生させたユーザーのアバターのオブジェクトキー。未設定なら null。',
      example: 'avatars/tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: '通知を組み立てる入力',
    example: {
      id: 'tz4a98xxat96iws9zmbrgj3a',
      type: 'follow',
      read: true,
      createdAt: '2026-01-15T09:30:00.000Z',
      fromId: 'tz4a98xxat96iws9zmbrgj3a',
      fromUsername: 'alice',
      fromFullName: 'Alice',
      fromProfileImg: 'avatars/tz4a98xxat96iws9zmbrgj3a',
    },
  })

/**
 * 通知のレスポンス表現を組み立てる。D1 には触れない純粋関数。
 *
 * readNotificationsByUser の JOIN 結果は送り主の列が from* として平らに並んでいるので、
 * makeUserSummary で `from` の入れ子にまとめ直す。
 *
 * @param input.id - 対象の通知 ID
 * @param input.type - 通知の種類（follow）
 * @param input.read - 既読フラグ
 * @param input.createdAt - 作成日時
 * @param input.fromId - 通知を発生させたユーザーの ID
 * @param input.fromUsername - 通知を発生させたユーザーのユーザー名
 * @param input.fromFullName - 通知を発生させたユーザーの表示名
 * @param input.fromProfileImg - 通知を発生させたユーザーのアバターのオブジェクトキー。未設定なら null
 * @returns レスポンス用の通知。from は送り主のユーザー概要（profileImg は配信 URL に変換済み）
 *
 * @example
 * ```ts
 * makeNotification({
 *   id: 'n1a2b3c4d5e6f7g8h9i0j1k2',
 *   type: 'follow',
 *   read: false,
 *   createdAt: new Date('2026-01-15T09:30:00.000Z'),
 *   fromId: 'tz4a98xxat96iws9zmbrgj3a',
 *   fromUsername: 'alice',
 *   fromFullName: 'Alice',
 *   fromProfileImg: null,
 * })
 * // => {
 * //   id: 'n1a2b3c4d5e6f7g8h9i0j1k2',
 * //   type: 'follow',
 * //   read: false,
 * //   from: { id: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice', fullName: 'Alice', profileImg: null },
 * //   createdAt: Date(2026-01-15T09:30:00.000Z),
 * // }
 * ```
 */
export function makeNotification(input: z.infer<typeof MakeNotificationInput>) {
  return {
    id: input.id,
    type: input.type,
    read: input.read,
    from: UserDomain.makeUserSummary({
      id: input.fromId,
      username: input.fromUsername,
      fullName: input.fromFullName,
      profileImg: input.fromProfileImg,
    }),
    createdAt: input.createdAt,
  } as const
}
