import * as z from 'zod'

import * as UserDomain from './user'

const MakeCommentInput = z
  .object({
    id: z.string().meta({ description: 'コメント ID。', example: 'c0m9a2b3c4d5e6f7g8h9i0j1' }),
    postId: z
      .string()
      .meta({ description: 'コメントされた投稿の ID。', example: 'k9x2m4p7q1r8s3t6u0v5w2y8' }),
    text: z.string().meta({ description: 'コメントの本文。', example: 'いいですね！' }),
    createdAt: z.date().meta({
      description: '作成日時。',
      example: new Date('2026-01-15T09:30:00.000Z'),
    }),
    authorId: z.string().meta({
      description: 'コメントを書いたユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    authorUsername: z
      .string()
      .meta({ description: 'コメントを書いたユーザーのユーザー名。', example: 'alice' }),
    authorFullName: z
      .string()
      .meta({ description: 'コメントを書いたユーザーの表示名。', example: 'Alice' }),
    authorProfileImg: z.string().nullable().meta({
      description: 'コメントを書いたユーザーのアバターのオブジェクトキー。未設定なら null。',
      example: 'avatars/tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'コメントを組み立てる入力',
    example: {
      id: 'c0m9a2b3c4d5e6f7g8h9i0j1',
      postId: 'k9x2m4p7q1r8s3t6u0v5w2y8',
      text: 'いいですね！',
      createdAt: new Date('2026-01-15T09:30:00.000Z'),
      authorId: 'tz4a98xxat96iws9zmbrgj3a',
      authorUsername: 'alice',
      authorFullName: 'Alice',
      authorProfileImg: 'avatars/tz4a98xxat96iws9zmbrgj3a',
    },
  })

/**
 * コメントのレスポンス表現を組み立てる。D1 には触れない純粋関数。
 *
 * readComments / readComment の JOIN 結果は書いた人の列が author* として平らに並んでいるので、
 * makeUserSummary で `author` の入れ子にまとめ直す（profileImg は配信 URL に変換する）。
 *
 * @param input.id - コメント ID
 * @param input.postId - コメントされた投稿の ID
 * @param input.text - コメントの本文
 * @param input.createdAt - 作成日時
 * @param input.authorId - コメントを書いたユーザーの ID
 * @param input.authorUsername - コメントを書いたユーザーのユーザー名
 * @param input.authorFullName - コメントを書いたユーザーの表示名
 * @param input.authorProfileImg - コメントを書いたユーザーのアバターのオブジェクトキー。未設定なら null
 * @returns レスポンス用のコメント。author は書いた人のユーザー概要
 *
 * @example
 * ```ts
 * makeComment({
 *   id: 'c0m9a2b3c4d5e6f7g8h9i0j1',
 *   postId: 'k9x2m4p7q1r8s3t6u0v5w2y8',
 *   text: 'いいですね！',
 *   createdAt: new Date('2026-01-15T09:30:00.000Z'),
 *   authorId: 'tz4a98xxat96iws9zmbrgj3a',
 *   authorUsername: 'alice',
 *   authorFullName: 'Alice',
 *   authorProfileImg: null,
 * })
 * // => {
 * //   id: 'c0m9a2b3c4d5e6f7g8h9i0j1',
 * //   postId: 'k9x2m4p7q1r8s3t6u0v5w2y8',
 * //   text: 'いいですね！',
 * //   author: { id: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice', fullName: 'Alice', profileImg: null },
 * //   createdAt: Date(2026-01-15T09:30:00.000Z),
 * // }
 * ```
 */
export function makeComment(input: z.infer<typeof MakeCommentInput>) {
  return {
    id: input.id,
    postId: input.postId,
    text: input.text,
    author: UserDomain.makeUserSummary({
      id: input.authorId,
      username: input.authorUsername,
      fullName: input.authorFullName,
      profileImg: input.authorProfileImg,
    }),
    createdAt: input.createdAt,
  } as const
}

const IsCommentAuthorInput = z
  .object({
    authorId: z.string().meta({
      description: 'コメントを書いたユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    userId: z.string().meta({
      description: '操作しようとしているユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'コメントを書いた本人かを判定する入力',
    example: { authorId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * userId がコメントを書いた本人かを判定する。D1 には触れない純粋関数。
 *
 * コメントの削除の判断に使う（本人でなければ usecase が ForbiddenError にする）。
 * 投稿者であっても、他人のコメントは消せない。
 *
 * @param input.authorId - コメントを書いたユーザーの ID（readCommentMeta で読んだ comments.authorId）
 * @param input.userId - 操作しようとしているユーザーの ID（ログイン中のユーザー）
 * @returns 本人なら true
 *
 * @example
 * ```ts
 * isCommentAuthor({ authorId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' }) // => true
 * isCommentAuthor({ authorId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'k9x2m4p7q1r8s3t6u0v5w2y8' }) // => false
 * ```
 */
export function isCommentAuthor(input: z.infer<typeof IsCommentAuthorInput>) {
  return input.authorId === input.userId
}
