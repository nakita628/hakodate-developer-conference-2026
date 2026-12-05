import * as z from 'zod'

import * as UserDomain from './user'

const MakeNotificationInput = z
  .object({
    id: z.string().meta({ description: '対象の通知 ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    type: z.enum(['follow', 'mention', 'like', 'comment']).meta({
      description: '通知の種類（follow / mention / like / comment）。',
      example: 'mention',
    }),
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
    postId: z.string().nullable().meta({
      description:
        '通知のもとになった投稿の ID（mention / like / comment のとき。follow では null）。',
      example: 'k9x2m4p7q1r8s3t6u0v5w2y8',
    }),
    postText: z.string().nullable().meta({
      description: '通知のもとになった投稿の本文。投稿がないときは null。',
      example: '@bob こんにちは！',
    }),
  })
  .readonly()
  .meta({
    description: '通知を組み立てる入力',
    example: {
      id: 'tz4a98xxat96iws9zmbrgj3a',
      type: 'mention',
      read: true,
      createdAt: '2026-01-15T09:30:00.000Z',
      fromId: 'tz4a98xxat96iws9zmbrgj3a',
      fromUsername: 'alice',
      fromFullName: 'Alice',
      fromProfileImg: 'avatars/tz4a98xxat96iws9zmbrgj3a',
      postId: 'k9x2m4p7q1r8s3t6u0v5w2y8',
      postText: '@bob こんにちは！',
    },
  })

/**
 * 通知のレスポンス表現を組み立てる。D1 には触れない純粋関数。
 *
 * readNotificationsByUser の JOIN 結果は送り主の列が from* として平らに並んでいるので、
 * makeUserSummary で `from` の入れ子にまとめ直す。投稿の列（postId / postText）は、postId があるとき
 * （mention / like / comment）だけ `post` の入れ子にする。follow では `post` のキー自体を出力に含めない。
 *
 * @param input.id - 対象の通知 ID
 * @param input.type - 通知の種類（follow / mention / like / comment）
 * @param input.read - 既読フラグ
 * @param input.createdAt - 作成日時
 * @param input.fromId - 通知を発生させたユーザーの ID
 * @param input.fromUsername - 通知を発生させたユーザーのユーザー名
 * @param input.fromFullName - 通知を発生させたユーザーの表示名
 * @param input.fromProfileImg - 通知を発生させたユーザーのアバターのオブジェクトキー。未設定なら null
 * @param input.postId - 通知のもとになった投稿の ID（mention / like / comment のとき。follow では null）
 * @param input.postText - 通知のもとになった投稿の本文。投稿がないときは null
 * @returns レスポンス用の通知。from は送り主のユーザー概要（profileImg は配信 URL に変換済み）。
 *   post は mention / like / comment のときだけ付く（本文が null なら text のキーは含めない）
 *
 * @example
 * ```ts
 * makeNotification({
 *   id: 'n1a2b3c4d5e6f7g8h9i0j1k2',
 *   type: 'mention',
 *   read: false,
 *   createdAt: new Date('2026-01-15T09:30:00.000Z'),
 *   fromId: 'tz4a98xxat96iws9zmbrgj3a',
 *   fromUsername: 'alice',
 *   fromFullName: 'Alice',
 *   fromProfileImg: null,
 *   postId: 'k9x2m4p7q1r8s3t6u0v5w2y8',
 *   postText: '@bob こんにちは！',
 * })
 * // => {
 * //   id: 'n1a2b3c4d5e6f7g8h9i0j1k2',
 * //   type: 'mention',
 * //   read: false,
 * //   from: { id: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice', fullName: 'Alice', profileImg: null },
 * //   post: { id: 'k9x2m4p7q1r8s3t6u0v5w2y8', text: '@bob こんにちは！' },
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
    ...(input.postId !== null
      ? {
          post: {
            id: input.postId,
            ...(input.postText !== null ? { text: input.postText } : {}),
          },
        }
      : {}),
    createdAt: input.createdAt,
  } as const
}
