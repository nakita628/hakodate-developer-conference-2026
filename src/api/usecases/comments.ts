import { Effect } from 'effect'
import * as z from 'zod'

import * as CommentDomain from '@/api/domain'
import * as CursorDomain from '@/api/domain'
import { ForbiddenError, NotFoundError } from '@/api/errors'
import * as CommentService from '@/api/services'
import * as PostService from '@/api/services'

const ReadCommentsInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: 'コメントを一覧する投稿の ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    cursor: z.string().brand<'Cursor'>().optional().meta({
      description: '前のページのレスポンスの nextCursor。省略すると先頭から。',
      example: '2026-01-15T09:30:00.000+00:00_k9x2m4p7q1r8s3t6u0v5w2y8',
    }),
    rows: z.number().brand<'Rows'>().meta({ description: '1 ページあたりの件数。', example: 20 }),
  })
  .readonly()
  .meta({
    description: 'コメント一覧を読み込む入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a', rows: 20 },
  })

/**
 * 投稿へのコメントを 1 ページ分読み込み、書いた人をつけて返す。投稿がなければ NotFoundError。
 * 次のページのカーソルは、1 ページ分ちょうど取れたときだけ作る（それより少なければ、もう次はない）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readComments
 *   participant P as PostService (D1)
 *   participant S as CommentService (D1)
 *   U->>P: readPostMeta
 *   alt 投稿がない
 *     P-->>U: なし
 *     U-->>U: NotFoundError
 *   else 投稿がある
 *     P-->>U: postMeta
 *     Note over U: cursor を parseCursor で読む（形は入口で確かめ済み）
 *     U->>S: readComments
 *     S-->>U: rows（コメントと書いた人の列）
 *     Note over U: makeComment で組み立て、makeNextCursor で次のカーソルを作る
 *   end
 * ```
 *
 * @param input.postId - コメントを一覧する投稿の ID
 * @param input.cursor - 前のページの nextCursor。任意
 * @param input.rows - 1 ページの件数
 * @returns `{ items, nextCursor }`。items は組み立て済みのコメント（新しい順）、nextCursor は次のページのカーソル（もうなければ null）
 * @throws NotFoundError 投稿が存在しないとき（→ 404）
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readComments(input: z.infer<typeof ReadCommentsInput>) {
  return Effect.gen(function* () {
    const { postId, cursor, rows: limit } = input
    const postMeta = yield* PostService.readPostMeta({ postId })
    if (postMeta === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    const rows = yield* CommentService.readComments({
      postId,
      limit,
      cursor: cursor === undefined ? undefined : CursorDomain.parseCursor({ cursor }),
    })
    return {
      items: rows.map((row) => CommentDomain.makeComment(row)),
      nextCursor: CursorDomain.makeNextCursor({
        rows: rows.map((row) => ({ sortAt: row.sortAt, id: row.id }) as const),
        limit,
      }),
    } as const
  })
}

const CreateCommentInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: 'コメントする投稿の ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    authorId: z.string().brand<'UserId'>().meta({
      description: 'コメントを書くユーザーの ID。',
      example: 'xgse0sntpq34tdmc1qlu18dn',
    }),
    text: z.string().meta({ description: 'コメントの本文。', example: 'いいですね！' }),
  })
  .readonly()
  .meta({
    description: 'コメントを作成する入力',
    example: {
      postId: 'tz4a98xxat96iws9zmbrgj3a',
      authorId: 'xgse0sntpq34tdmc1qlu18dn',
      text: 'いいですね！',
    },
  })

/**
 * 投稿にコメントし、組み立てたコメントを返す。
 * 自分以外の投稿なら、投稿者に通知（type = comment）を送る（同じ投稿へのコメントの通知は 1 人につき 1 件）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createComment
 *   participant P as PostService (D1)
 *   participant S as CommentService (D1)
 *   U->>P: readPostMeta
 *   alt 投稿がない
 *     P-->>U: なし
 *     U-->>U: NotFoundError
 *   else 投稿がある
 *     P-->>U: postMeta（authorId = 通知の宛先）
 *     U->>S: createComment（comments と、自分以外への通知を 1 回の batch で挿入）
 *     Note over U: 直前に投稿か自分のアカウントが削除されていれば ForeignKeyConstraintError で失敗する
 *     U->>S: readComment（書いた人の列と一緒に読み直す）
 *     alt 読めた
 *       Note over U: makeComment で組み立て
 *     else 読めない（直後に削除された）
 *       U-->>U: NotFoundError
 *     end
 *   end
 * ```
 *
 * @param input.postId - コメントする投稿の ID
 * @param input.authorId - コメントを書くユーザー = ログイン中ユーザー
 * @param input.text - コメントの本文（前後の空白は入口で除いてある）
 * @returns 作成したコメント
 * @throws NotFoundError 投稿が存在しないとき。作成の直後にコメントか書いた人が削除されたときも含む（→ 404）
 * @throws ForeignKeyConstraintError 書き込みの直前に投稿か自分のアカウントが削除されたとき（→ 404）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function createComment(input: z.infer<typeof CreateCommentInput>) {
  return Effect.gen(function* () {
    const { postId, authorId, text } = input
    const postMeta = yield* PostService.readPostMeta({ postId })
    if (postMeta === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    const created = yield* CommentService.createComment({
      postId,
      authorId,
      postAuthorId: postMeta.authorId,
      text,
    })
    const record =
      created === undefined
        ? undefined
        : yield* CommentService.readComment({ commentId: created.id })
    if (record === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: 'コメントが見つかりません' }))
    }
    return CommentDomain.makeComment(record)
  })
}

const DeleteCommentInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: 'コメントされた投稿の ID（パスの値）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    commentId: z.string().brand<'CommentId'>().meta({
      description: '削除するコメントの ID。',
      example: 'c0m9a2b3c4d5e6f7g8h9i0j1',
    }),
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '操作するユーザーの ID。', example: 'xgse0sntpq34tdmc1qlu18dn' }),
  })
  .readonly()
  .meta({
    description: 'コメントを削除する入力',
    example: {
      postId: 'tz4a98xxat96iws9zmbrgj3a',
      commentId: 'c0m9a2b3c4d5e6f7g8h9i0j1',
      userId: 'xgse0sntpq34tdmc1qlu18dn',
    },
  })

/**
 * コメントを削除する。削除できるのはコメントを書いた本人だけ（投稿者でも他人のコメントは消せない）。
 * コメントがない・パスの投稿へのコメントでないときは NotFoundError にする。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteComment
 *   participant S as CommentService (D1)
 *   U->>S: readCommentMeta
 *   S-->>U: commentMeta（postId / authorId）
 *   alt 存在しない・別の投稿へのコメント
 *     U-->>U: NotFoundError
 *   else 本人のコメントではない（isCommentAuthor が false）
 *     U-->>U: ForbiddenError
 *   else 本人のコメント
 *     U->>S: deleteComment
 *   end
 * ```
 *
 * @param input.postId - コメントされた投稿の ID（パスの値）
 * @param input.commentId - 削除するコメントの ID
 * @param input.userId - 操作するユーザー = ログイン中ユーザー
 * @returns なし（void）
 * @throws NotFoundError コメントが存在しない・その投稿へのコメントでないとき（→ 404）
 * @throws ForbiddenError コメントを書いた本人ではないとき（→ 403）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function deleteComment(input: z.infer<typeof DeleteCommentInput>) {
  return Effect.gen(function* () {
    const { postId, commentId, userId } = input
    const commentMeta = yield* CommentService.readCommentMeta({ commentId })
    if (commentMeta === undefined || commentMeta.postId !== postId) {
      return yield* Effect.fail(new NotFoundError({ message: 'コメントが見つかりません' }))
    }
    if (!CommentDomain.isCommentAuthor({ authorId: commentMeta.authorId, userId })) {
      return yield* Effect.fail(new ForbiddenError({ message: '自分のコメントのみ削除できます' }))
    }
    yield* CommentService.deleteComment({ commentId })
  })
}
