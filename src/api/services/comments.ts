import { and, desc, eq, sql } from 'drizzle-orm'
import { Effect } from 'effect'
import * as z from 'zod'

import { DatabaseError, ForeignKeyConstraintError } from '@/api/errors'
import { db } from '@/api/infra'
import { comments, notifications, users } from '@/db'

const ReadCommentsInput = z
  .object({
    postId: z
      .string()
      .meta({ description: 'コメントされた投稿の ID。', example: 'k9x2m4p7q1r8s3t6u0v5w2y8' }),
    limit: z.number().brand<'Rows'>().meta({ description: '読み込む最大行数。', example: 20 }),
    cursor: z
      .object({ sortAt: z.string(), id: z.string() })
      .readonly()
      .optional()
      .meta({
        description:
          'この位置（前のページの最後の行の並び順の日時と ID）より古い行から読む。省略すると先頭から。',
        example: { sortAt: '2026-01-15T09:30:00.000+00:00', id: 'c0m9a2b3c4d5e6f7g8h9i0j1' },
      }),
  })
  .readonly()
  .meta({
    description: '投稿へのコメントを読み込む入力',
    example: { postId: 'k9x2m4p7q1r8s3t6u0v5w2y8', limit: 20 },
  })

/**
 * 投稿へのコメントを、新しい順に読む（1 ページ分）。書いた人の列を INNER JOIN で一緒に読む。
 *
 * インデックス `(postId, createdAt)` で絞り込みと並べ替えをまかなう。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ comments : "authorId で INNER JOIN（書いた人）"
 *   comments {
 *     string id PK "コメント ID"
 *     string text "本文"
 *     string postId FK "コメントされた投稿（posts.id）"
 *     string authorId FK "書いた人（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名"
 *     string fullName "表示名"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *   }
 * ```
 *
 * 発行される SQL（列に別名は付かない。drizzle が select の順に sortAt / author* へ詰め替える）:
 *
 * ```sql
 * SELECT comments.id, comments.postId, comments.text, comments.createdAt, comments.createdAt,
 *   users.id, users.username, users.fullName, users.profileImg
 * FROM comments
 * INNER JOIN users ON users.id = comments.authorId
 * WHERE comments.postId = ?
 *   AND (comments.createdAt, comments.id) < (?, ?) -- cursor があるときだけ
 * ORDER BY comments.createdAt DESC, comments.id DESC
 * LIMIT ?
 * ```
 *
 * @param input.postId - コメントされた投稿の ID
 * @param input.limit - 1 ページの最大件数
 * @param input.cursor - この位置（前のページの最後の行の並び順の日時と ID）より古い行から読む。省略すると先頭から
 * @returns コメントの行（id / postId / text / createdAt、並び順のキー sortAt（DB に保存されている createdAt の文字列そのまま）、
 *   書いた人の authorId / authorUsername / authorFullName / authorProfileImg）の配列を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readComments(input: z.infer<typeof ReadCommentsInput>) {
  const { postId, limit, cursor } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: comments.id,
          postId: comments.postId,
          text: comments.text,
          createdAt: comments.createdAt,
          sortAt: sql<string>`${comments.createdAt}`,
          authorId: users.id,
          authorUsername: users.username,
          authorFullName: users.fullName,
          authorProfileImg: users.profileImg,
        })
        .from(comments)
        .innerJoin(users, eq(users.id, comments.authorId))
        .where(
          and(
            eq(comments.postId, postId),
            cursor !== undefined
              ? sql`(${comments.createdAt}, ${comments.id}) < (${cursor.sortAt}, ${cursor.id})`
              : undefined,
          ),
        )
        .orderBy(desc(comments.createdAt), desc(comments.id))
        .limit(limit)
        .all(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadCommentInput = z
  .object({
    commentId: z
      .string()
      .meta({ description: '対象のコメント ID。', example: 'c0m9a2b3c4d5e6f7g8h9i0j1' }),
  })
  .readonly()
  .meta({
    description: 'コメントを 1 件読み込む入力',
    example: { commentId: 'c0m9a2b3c4d5e6f7g8h9i0j1' },
  })

/**
 * コメントを ID で 1 件、書いた人の列と一緒に読む。作成の直後に、レスポンスを組み立てるのに使う。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ comments : "authorId で INNER JOIN（書いた人）"
 *   comments {
 *     string id PK "コメント ID"
 *     string text "本文"
 *     string postId FK "コメントされた投稿（posts.id）"
 *     string authorId FK "書いた人（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名"
 *     string fullName "表示名"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT comments.id, comments.postId, comments.text, comments.createdAt,
 *   users.id, users.username, users.fullName, users.profileImg
 * FROM comments
 * INNER JOIN users ON users.id = comments.authorId
 * WHERE comments.id = ?
 * ```
 *
 * @param input.commentId - 読むコメントの ID
 * @returns コメントの行（id / postId / text / createdAt と、書いた人の authorId / authorUsername / authorFullName /
 *   authorProfileImg）を返す Effect。見つからなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readComment(input: z.infer<typeof ReadCommentInput>) {
  const { commentId } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: comments.id,
          postId: comments.postId,
          text: comments.text,
          createdAt: comments.createdAt,
          authorId: users.id,
          authorUsername: users.username,
          authorFullName: users.fullName,
          authorProfileImg: users.profileImg,
        })
        .from(comments)
        .innerJoin(users, eq(users.id, comments.authorId))
        .where(eq(comments.id, commentId))
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadCommentMetaInput = z
  .object({
    commentId: z
      .string()
      .meta({ description: '対象のコメント ID。', example: 'c0m9a2b3c4d5e6f7g8h9i0j1' }),
  })
  .readonly()
  .meta({
    description: 'コメントのメタ情報を読み込む入力',
    example: { commentId: 'c0m9a2b3c4d5e6f7g8h9i0j1' },
  })

/**
 * コメントの削除に要る最小限の列（id / postId / authorId）だけを ID で読む。
 *
 * postId はパスの投稿と合っているかの確認に、authorId は本人かどうかの判定（isCommentAuthor）に使う。
 *
 * ```mermaid
 * erDiagram
 *   comments {
 *     string id PK "コメント ID"
 *     string postId FK "コメントされた投稿（posts.id）"
 *     string authorId FK "書いた人（users.id）"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, postId, authorId FROM comments WHERE id = ?
 * ```
 *
 * @param input.commentId - 削除しようとしているコメントの ID
 * @returns `{ id, postId, authorId }` を返す Effect。見つからなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readCommentMeta(input: z.infer<typeof ReadCommentMetaInput>) {
  const { commentId } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({ id: comments.id, postId: comments.postId, authorId: comments.authorId })
        .from(comments)
        .where(eq(comments.id, commentId))
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const CreateCommentInput = z
  .object({
    postId: z
      .string()
      .meta({ description: 'コメントする投稿の ID。', example: 'k9x2m4p7q1r8s3t6u0v5w2y8' }),
    authorId: z.string().meta({
      description: 'コメントを書くユーザーの ID。通知の送り主になる。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    postAuthorId: z.string().meta({
      description: '投稿者のユーザー ID。通知の宛先になる。',
      example: 'xgse0sntpq34tdmc1qlu18dn',
    }),
    text: z.string().meta({ description: 'コメントの本文。', example: 'いいですね！' }),
  })
  .readonly()
  .meta({
    description: 'コメントを作成する入力',
    example: {
      postId: 'k9x2m4p7q1r8s3t6u0v5w2y8',
      authorId: 'tz4a98xxat96iws9zmbrgj3a',
      postAuthorId: 'xgse0sntpq34tdmc1qlu18dn',
      text: 'いいですね！',
    },
  })

/**
 * コメントを 1 件挿入し、投稿者に通知（type = comment）を送る。id は cuid2 で自動発行する。
 *
 * comments と notifications への 2 つの INSERT を db.batch で 1 往復・1 トランザクションにまとめる。
 * 自分の投稿へのコメントでは通知を作らない（発行するのは comments への 1 文だけ）。
 * 通知は一意制約 `(fromId, toId, type, postId)` と ON CONFLICT DO NOTHING で、同じ投稿への同じ人のコメントにつき
 * 1 件（何度コメントしても、通知が残っている限り増えない）。
 *
 * ```mermaid
 * erDiagram
 *   posts ||--o{ comments : "postId"
 *   posts ||--o{ notifications : "postId（コメントされた投稿）"
 *   comments {
 *     string id PK "コメント ID"
 *     string text "本文"
 *     string postId FK "コメントされた投稿（posts.id）"
 *     string authorId FK "書いた人（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   notifications {
 *     string id PK "通知 ID"
 *     string type "種類（comment）"
 *     boolean read "既読フラグ"
 *     string fromId FK "コメントを書いたユーザー（users.id）"
 *     string toId FK "投稿者（users.id）"
 *     string postId FK "コメントされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（db.batch が 1 トランザクション内で配列順に実行する。id は JS 側の $defaultFn(cuid2)、
 * read は既定値の false（0）、createdAt は JS 側の現在時刻を `?` でバインドする）:
 *
 * ```sql
 * -- 1. comments
 * INSERT INTO comments (id, text, postId, authorId, createdAt) VALUES (?, ?, ?, ?, ?)
 * RETURNING id;
 * -- 2. notifications（自分の投稿なら発行しない）
 * INSERT INTO notifications (id, type, read, fromId, toId, postId, createdAt)
 * VALUES (?, ?, ?, ?, ?, ?, ?)
 * ON CONFLICT DO NOTHING;
 * ```
 *
 * @param input.postId - コメントする投稿の ID
 * @param input.authorId - コメントを書くユーザーの ID（ログイン中のユーザー）
 * @param input.postAuthorId - 投稿者のユーザー ID（通知の宛先。本人なら通知しない）
 * @param input.text - コメントの本文（前後の空白は入口で除いてある）
 * @returns 挿入したコメントの `{ id }` を返す Effect（RETURNING の行。D1 が行を返さなかったときだけ undefined）
 * @throws ForeignKeyConstraintError 投稿かアカウントが削除済みのとき（外部キー違反。handler で → 404）
 * @throws DatabaseError それ以外で D1 へのクエリが失敗したとき（→ 503）
 */
export function createComment(input: z.infer<typeof CreateCommentInput>) {
  const { postId, authorId, postAuthorId, text } = input
  return Effect.tryPromise({
    try: async () => {
      const insertComment = db
        .insert(comments)
        .values({ postId, authorId, text })
        .returning({ id: comments.id })
      if (authorId === postAuthorId) {
        const [inserted] = await db.batch([insertComment])
        return inserted.at(0)
      }
      const [inserted] = await db.batch([
        insertComment,
        db
          .insert(notifications)
          .values({ type: 'comment', fromId: authorId, toId: postAuthorId, postId })
          .onConflictDoNothing(),
      ])
      return inserted.at(0)
    },
    catch: (cause) =>
      // 外部キー違反（投稿かアカウントが削除済み）は ForeignKeyConstraintError にする。drizzle は D1 の例外を cause に包んでいる。
      cause instanceof Error &&
      cause.cause instanceof Error &&
      cause.cause.message.includes('FOREIGN KEY constraint failed')
        ? new ForeignKeyConstraintError({ cause })
        : new DatabaseError({ cause }),
  })
}

const DeleteCommentInput = z
  .object({
    commentId: z
      .string()
      .meta({ description: '対象のコメント ID。', example: 'c0m9a2b3c4d5e6f7g8h9i0j1' }),
  })
  .readonly()
  .meta({
    description: 'コメントを削除する入力',
    example: { commentId: 'c0m9a2b3c4d5e6f7g8h9i0j1' },
  })

/**
 * コメントを ID で 1 件削除する。対象がなくてもエラーにしない。
 * 本人かどうかの確認は usecase の責務（先に readCommentMeta で authorId を読んでおく）。
 *
 * ```mermaid
 * erDiagram
 *   comments {
 *     string id PK "コメント ID"
 *     string text "本文"
 *     string postId FK "コメントされた投稿（posts.id）"
 *     string authorId FK "書いた人（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * DELETE FROM comments WHERE id = ?
 * ```
 *
 * @param input.commentId - 削除するコメントの ID
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function deleteComment(input: z.infer<typeof DeleteCommentInput>) {
  const { commentId } = input
  return Effect.tryPromise({
    try: () => db.delete(comments).where(eq(comments.id, commentId)),
    catch: (cause) => new DatabaseError({ cause }),
  })
}
