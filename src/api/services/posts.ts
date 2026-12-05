import { and, count, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import { unionAll } from 'drizzle-orm/sqlite-core'
import { Effect } from 'effect'
import * as z from 'zod'

import { DatabaseError, ForeignKeyConstraintError } from '@/api/errors'
import { db } from '@/api/infra'
import {
  bookmarks,
  comments,
  follows,
  likes,
  mentions,
  notifications,
  posts,
  reposts,
  users,
} from '@/db'

const ReadPostsInput = z
  .object({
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
  .meta({ description: '投稿一覧を読み込む入力', example: { limit: 20 } })

/**
 * 全体フィード（すべての投稿）を新しい順に読む（1 ページ分）。posts 単表で JOIN はしない。
 *
 * ほかのフィードと同じ形で makePosts に渡せるよう、repostedById を常に null で付ける。
 *
 * ```mermaid
 * erDiagram
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL（列に別名は付かない。drizzle が select の順に repostedById / feedSortAt へ詰め替える）:
 *
 * ```sql
 * SELECT id, text, img, authorId, createdAt, updatedAt, NULL, createdAt
 * FROM posts
 * WHERE (createdAt, id) < (?, ?) -- cursor があるときだけ
 * ORDER BY createdAt DESC, id DESC
 * LIMIT ?
 * ```
 *
 * @param input.limit - 1 ページの最大件数
 * @param input.cursor - この位置（前のページの最後の行の並び順の日時と ID）より古い行から読む。省略すると先頭から
 * @returns posts の行（id / text / img / authorId / createdAt / updatedAt）に、repostedById（常に null）と
 *   feedSortAt（並び順のキー。DB に保存されている createdAt の文字列そのまま）を足した配列を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readPosts(input: z.infer<typeof ReadPostsInput>) {
  const { limit, cursor } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: posts.id,
          text: posts.text,
          img: posts.img,
          authorId: posts.authorId,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
          repostedById: sql<string | null>`null`,
          feedSortAt: sql<string>`${posts.createdAt}`,
        })
        .from(posts)
        .where(
          cursor !== undefined
            ? sql`(${posts.createdAt}, ${posts.id}) < (${cursor.sortAt}, ${cursor.id})`
            : undefined,
        )
        .orderBy(desc(posts.createdAt), desc(posts.id))
        .limit(limit)
        .all(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadPostsByAuthorInput = z
  .object({
    authorId: z
      .string()
      .meta({ description: '投稿者のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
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
    description: '投稿者ごとの投稿一覧を読み込む入力',
    example: { authorId: 'tz4a98xxat96iws9zmbrgj3a', limit: 20 },
  })

/**
 * ユーザーのプロフィールのフィード（本人の投稿 ＋ 本人がリポストした投稿）を新しい順に読む（1 ページ分）。
 *
 * 並び順のキー feedSortAt は、本人の投稿なら投稿日時、リポストならリポストした日時。
 * 本人が自分の投稿をリポストしているときは同じ投稿が 2 行になるので、ROW_NUMBER で新しい方の 1 行だけ残す。
 *
 * ```mermaid
 * erDiagram
 *   posts ||--o{ reposts : "postId で INNER JOIN（リポストされた投稿）"
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 *   reposts {
 *     string userId PK, FK "リポストしたユーザー（users.id）"
 *     string postId PK, FK "リポストされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 取得の形（2 つの枝を unionAll し、同じ id を ROW_NUMBER で重複排除して feedSortAt 順に並べる）:
 *
 * ```mermaid
 * flowchart TD
 *   A[authored: posts WHERE authorId = X] --> U{unionAll}
 *   R[reposted: reposts INNER JOIN posts WHERE reposts.userId = X] --> U
 *   U --> D[id ごとに ROW_NUMBER → rn=1]
 *   D --> O[ORDER BY feedSortAt DESC / cursor より古い行 / limit]
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, text, img, authorId, createdAt, updatedAt, repostedById, feedSortAt
 * FROM (
 *   SELECT id, text, img, authorId, createdAt, updatedAt, repostedById, feedSortAt,
 *     ROW_NUMBER() OVER (PARTITION BY id ORDER BY feedSortAt DESC, repostedById DESC) AS rn
 *   FROM (
 *     SELECT id, text, img, authorId, createdAt, updatedAt,
 *       NULL AS repostedById, createdAt AS feedSortAt
 *     FROM posts
 *     WHERE authorId = ?
 *     UNION ALL
 *     SELECT posts.id, posts.text, posts.img, posts.authorId, posts.createdAt, posts.updatedAt,
 *       reposts.userId AS repostedById, reposts.createdAt AS feedSortAt
 *     FROM reposts
 *     INNER JOIN posts ON posts.id = reposts.postId
 *     WHERE reposts.userId = ?
 *   ) feed
 * ) ranked
 * WHERE rn = ? AND (feedSortAt, ranked.id) < (?, ?) -- cursor の条件は cursor があるときだけ
 * ORDER BY feedSortAt DESC, ranked.id DESC
 * LIMIT ?
 * ```
 *
 * @param input.authorId - フィードを表示するユーザーの ID
 * @param input.limit - 1 ページの最大件数
 * @param input.cursor - この位置（前のページの最後の行の並び順の日時と ID）より古い行から読む。省略すると先頭から
 * @returns posts の行（id / text / img / authorId / createdAt / updatedAt）に、repostedById（リポストした人。本人の投稿なら null）と
 *   feedSortAt（並び順のキー。DB に保存されている日時の文字列そのまま）を足した配列を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readPostsByAuthor(input: z.infer<typeof ReadPostsByAuthorInput>) {
  const { authorId, limit, cursor } = input
  return Effect.tryPromise({
    try: () => {
      const authored = db
        .select({
          id: posts.id,
          text: posts.text,
          img: posts.img,
          authorId: posts.authorId,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
          repostedById: sql<string | null>`null`.as('repostedById'),
          feedSortAt: sql<string>`${posts.createdAt}`.as('feedSortAt'),
        })
        .from(posts)
        .where(eq(posts.authorId, authorId))
      const reposted = db
        .select({
          id: posts.id,
          text: posts.text,
          img: posts.img,
          authorId: posts.authorId,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
          repostedById: sql<string | null>`${reposts.userId}`.as('repostedById'),
          feedSortAt: sql<string>`${reposts.createdAt}`.as('feedSortAt'),
        })
        .from(reposts)
        .innerJoin(posts, eq(posts.id, reposts.postId))
        .where(eq(reposts.userId, authorId))
      const feed = unionAll(authored, reposted).as('feed')
      const ranked = db
        .select({
          id: feed.id,
          text: feed.text,
          img: feed.img,
          authorId: feed.authorId,
          createdAt: feed.createdAt,
          updatedAt: feed.updatedAt,
          repostedById: feed.repostedById,
          feedSortAt: feed.feedSortAt,
          rn: sql<number>`row_number() over (partition by ${feed.id} order by ${feed.feedSortAt} desc, ${feed.repostedById} desc)`.as(
            'rn',
          ),
        })
        .from(feed)
        .as('ranked')
      return db
        .select({
          id: ranked.id,
          text: ranked.text,
          img: ranked.img,
          authorId: ranked.authorId,
          createdAt: ranked.createdAt,
          updatedAt: ranked.updatedAt,
          repostedById: ranked.repostedById,
          feedSortAt: ranked.feedSortAt,
        })
        .from(ranked)
        .where(
          and(
            eq(ranked.rn, 1),
            cursor !== undefined
              ? sql`(${ranked.feedSortAt}, ${ranked.id}) < (${cursor.sortAt}, ${cursor.id})`
              : undefined,
          ),
        )
        .orderBy(desc(ranked.feedSortAt), desc(ranked.id))
        .limit(limit)
        .all()
    },
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadFollowingPostsInput = z
  .object({
    viewerId: z.string().meta({
      description: '閲覧者のユーザー ID。この人がフォローしているユーザーの投稿とリポストを読む。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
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
    description: 'フォロー中フィードの投稿を読み込む入力',
    example: { viewerId: 'tz4a98xxat96iws9zmbrgj3a', limit: 20 },
  })

/**
 * フォロー中フィード（フォローしている人の投稿 ＋ その人たちのリポスト）を新しい順に読む（1 ページ分）。
 *
 * 並び順のキー feedSortAt は、投稿なら投稿日時、リポストならリポストした日時。同じ投稿が複数行
 * （投稿とリポスト、複数人のリポスト）になったら、ROW_NUMBER で一番新しい 1 行だけ残す。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ follows : "サブクエリ: followerId=閲覧者 → followingId（フォロー先）"
 *   users ||--o{ posts : "authorId IN フォロー先（フォロー先の投稿）"
 *   users ||--o{ reposts : "userId IN フォロー先（フォロー先のリポスト）"
 *   posts ||--o{ reposts : "postId で INNER JOIN（リポストされた投稿）"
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
 *   follows {
 *     string followerId PK, FK "フォローする側（users.id）"
 *     string followingId PK, FK "フォローされる側（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 *   reposts {
 *     string userId PK, FK "リポストしたユーザー（users.id）"
 *     string postId PK, FK "リポストされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 取得の形（followingIds サブクエリを両方の枝に適用して unionAll し、ROW_NUMBER で重複排除する）:
 *
 * ```mermaid
 * flowchart TD
 *   SUB[follows WHERE followerId = 閲覧者 → followingId] --> A
 *   SUB --> R
 *   A[authored: posts WHERE authorId IN sub] --> U{unionAll}
 *   R[reposted: reposts INNER JOIN posts WHERE userId IN sub] --> U
 *   U --> D[id ごとに ROW_NUMBER → rn=1]
 *   D --> O[ORDER BY feedSortAt DESC / cursor より古い行 / limit]
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, text, img, authorId, createdAt, updatedAt, repostedById, feedSortAt
 * FROM (
 *   SELECT id, text, img, authorId, createdAt, updatedAt, repostedById, feedSortAt,
 *     ROW_NUMBER() OVER (PARTITION BY id ORDER BY feedSortAt DESC, repostedById DESC) AS rn
 *   FROM (
 *     SELECT id, text, img, authorId, createdAt, updatedAt,
 *       NULL AS repostedById, createdAt AS feedSortAt
 *     FROM posts
 *     WHERE authorId IN (SELECT followingId FROM follows WHERE followerId = ?)
 *     UNION ALL
 *     SELECT posts.id, posts.text, posts.img, posts.authorId, posts.createdAt, posts.updatedAt,
 *       reposts.userId AS repostedById, reposts.createdAt AS feedSortAt
 *     FROM reposts
 *     INNER JOIN posts ON posts.id = reposts.postId
 *     WHERE reposts.userId IN (SELECT followingId FROM follows WHERE followerId = ?)
 *   ) feed
 * ) ranked
 * WHERE rn = ? AND (feedSortAt, ranked.id) < (?, ?) -- cursor の条件は cursor があるときだけ
 * ORDER BY feedSortAt DESC, ranked.id DESC
 * LIMIT ?
 * ```
 *
 * @param input.viewerId - 閲覧者のユーザー ID（ログイン中のユーザー）
 * @param input.limit - 1 ページの最大件数
 * @param input.cursor - この位置（前のページの最後の行の並び順の日時と ID）より古い行から読む。省略すると先頭から
 * @returns posts の行（id / text / img / authorId / createdAt / updatedAt）に、repostedById（リポストした人。リポスト経由でなければ null）と
 *   feedSortAt（並び順のキー。DB に保存されている日時の文字列そのまま）を足した配列を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readFollowingPosts(input: z.infer<typeof ReadFollowingPostsInput>) {
  const { viewerId, limit, cursor } = input
  return Effect.tryPromise({
    try: () => {
      const followingIds = db
        .select({ followingId: follows.followingId })
        .from(follows)
        .where(eq(follows.followerId, viewerId))
      const authored = db
        .select({
          id: posts.id,
          text: posts.text,
          img: posts.img,
          authorId: posts.authorId,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
          repostedById: sql<string | null>`null`.as('repostedById'),
          feedSortAt: sql<string>`${posts.createdAt}`.as('feedSortAt'),
        })
        .from(posts)
        .where(inArray(posts.authorId, followingIds))
      const reposted = db
        .select({
          id: posts.id,
          text: posts.text,
          img: posts.img,
          authorId: posts.authorId,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
          repostedById: sql<string | null>`${reposts.userId}`.as('repostedById'),
          feedSortAt: sql<string>`${reposts.createdAt}`.as('feedSortAt'),
        })
        .from(reposts)
        .innerJoin(posts, eq(posts.id, reposts.postId))
        .where(inArray(reposts.userId, followingIds))
      const feed = unionAll(authored, reposted).as('feed')
      const ranked = db
        .select({
          id: feed.id,
          text: feed.text,
          img: feed.img,
          authorId: feed.authorId,
          createdAt: feed.createdAt,
          updatedAt: feed.updatedAt,
          repostedById: feed.repostedById,
          feedSortAt: feed.feedSortAt,
          rn: sql<number>`row_number() over (partition by ${feed.id} order by ${feed.feedSortAt} desc, ${feed.repostedById} desc)`.as(
            'rn',
          ),
        })
        .from(feed)
        .as('ranked')
      return db
        .select({
          id: ranked.id,
          text: ranked.text,
          img: ranked.img,
          authorId: ranked.authorId,
          createdAt: ranked.createdAt,
          updatedAt: ranked.updatedAt,
          repostedById: ranked.repostedById,
          feedSortAt: ranked.feedSortAt,
        })
        .from(ranked)
        .where(
          and(
            eq(ranked.rn, 1),
            cursor !== undefined
              ? sql`(${ranked.feedSortAt}, ${ranked.id}) < (${cursor.sortAt}, ${cursor.id})`
              : undefined,
          ),
        )
        .orderBy(desc(ranked.feedSortAt), desc(ranked.id))
        .limit(limit)
        .all()
    },
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadBookmarkedPostsInput = z
  .object({
    viewerId: z.string().meta({
      description: '閲覧者のユーザー ID。この人がブックマークした投稿を読む。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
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
    description: 'ブックマークした投稿を読み込む入力',
    example: { viewerId: 'tz4a98xxat96iws9zmbrgj3a', limit: 20 },
  })

/**
 * 閲覧者がブックマークした投稿を、ブックマークした日時の新しい順に読む（1 ページ分）。
 *
 * 並び順のキー（feedSortAt）は bookmarks.createdAt。ほかのフィードと同じ形で makePosts に渡せるよう、
 * repostedById を常に null で付ける。インデックス `(userId, createdAt)` で絞り込みと並べ替えをまかなう。
 *
 * ```mermaid
 * erDiagram
 *   posts ||--o{ bookmarks : "postId で INNER JOIN"
 *   bookmarks {
 *     string userId PK, FK "ブックマークしたユーザー（users.id）"
 *     string postId PK, FK "ブックマークされた投稿（posts.id）"
 *     datetime createdAt "ブックマークした日時（並び順のキー）"
 *   }
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL（列に別名は付かない。drizzle が select の順に repostedById / feedSortAt へ詰め替える）:
 *
 * ```sql
 * SELECT posts.id, posts.text, posts.img, posts.authorId, posts.createdAt, posts.updatedAt, NULL,
 *   bookmarks.createdAt
 * FROM bookmarks
 * INNER JOIN posts ON posts.id = bookmarks.postId
 * WHERE bookmarks.userId = ?
 *   AND (bookmarks.createdAt, posts.id) < (?, ?) -- cursor があるときだけ
 * ORDER BY bookmarks.createdAt DESC, posts.id DESC
 * LIMIT ?
 * ```
 *
 * @param input.viewerId - 閲覧者のユーザー ID（ログイン中のユーザー）
 * @param input.limit - 1 ページの最大件数
 * @param input.cursor - この位置（前のページの最後の行の並び順の日時と ID）より古い行から読む。省略すると先頭から
 * @returns posts の行（id / text / img / authorId / createdAt / updatedAt）に、repostedById（常に null）と
 *   feedSortAt（ブックマークした日時。DB に保存されている文字列そのまま）を足した配列を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readBookmarkedPosts(input: z.infer<typeof ReadBookmarkedPostsInput>) {
  const { viewerId, limit, cursor } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: posts.id,
          text: posts.text,
          img: posts.img,
          authorId: posts.authorId,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
          repostedById: sql<string | null>`null`,
          feedSortAt: sql<string>`${bookmarks.createdAt}`,
        })
        .from(bookmarks)
        .innerJoin(posts, eq(posts.id, bookmarks.postId))
        .where(
          and(
            eq(bookmarks.userId, viewerId),
            cursor !== undefined
              ? sql`(${bookmarks.createdAt}, ${posts.id}) < (${cursor.sortAt}, ${cursor.id})`
              : undefined,
          ),
        )
        .orderBy(desc(bookmarks.createdAt), desc(posts.id))
        .limit(limit)
        .all(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadPostInput = z
  .object({
    postId: z
      .string()
      .meta({ description: '対象の投稿 ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({ description: '投稿を 1 件読み込む入力', example: { postId: 'tz4a98xxat96iws9zmbrgj3a' } })

/**
 * 投稿を ID で 1 件読む。posts 単表で JOIN はしない。
 *
 * ```mermaid
 * erDiagram
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, text, img, authorId, createdAt, updatedAt FROM posts WHERE id = ?
 * ```
 *
 * @param input.postId - 読む投稿の ID
 * @returns posts の行（id / text / img / authorId / createdAt / updatedAt）を返す Effect。見つからなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readPost(input: z.infer<typeof ReadPostInput>) {
  const { postId } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: posts.id,
          text: posts.text,
          img: posts.img,
          authorId: posts.authorId,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
        })
        .from(posts)
        .where(eq(posts.id, postId))
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadPostPartsInput = z
  .object({
    postIds: z
      .array(z.string())
      .readonly()
      .meta({ description: '対象の投稿 ID の一覧。', example: ['tz4a98xxat96iws9zmbrgj3a'] }),
    authorIds: z
      .array(z.string())
      .readonly()
      .meta({ description: '解決するユーザー ID の一覧。', example: ['tz4a98xxat96iws9zmbrgj3a'] }),
    viewerId: z.string().meta({
      description: '閲覧者のユーザー ID。リポスト・いいね・ブックマーク済みかの判定に使う。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: '投稿の付随データを読み込む入力',
    example: {
      postIds: ['tz4a98xxat96iws9zmbrgj3a'],
      authorIds: ['tz4a98xxat96iws9zmbrgj3a'],
      viewerId: 'tz4a98xxat96iws9zmbrgj3a',
    },
  })

/**
 * 投稿の表示に要る付随データ（投稿者、リポスト数、閲覧者がリポスト済みか、メンションされたユーザー、
 * いいね数、閲覧者がいいね済みか、コメント数、閲覧者がブックマーク済みか）をまとめて読む。
 *
 * 互いに独立した 8 つの SELECT を db.batch で 1 往復にまとめる（Workers のサブリクエスト数の節約にもなる）。
 * 結果の突き合わせは makePosts が行う。postIds / authorIds は空でないこと（空なら呼び出し側で打ち切る）。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ reposts : "3. userId = 閲覧者 で絞り込み"
 *   users ||--o{ mentions : "4. userId で INNER JOIN（メンションされたユーザー）"
 *   users ||--o{ likes : "6. userId = 閲覧者 で絞り込み"
 *   users ||--o{ bookmarks : "8. userId = 閲覧者 で絞り込み"
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *   }
 *   reposts {
 *     string userId PK, FK "リポストしたユーザー（users.id）"
 *     string postId PK, FK "リポストされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   mentions {
 *     string postId PK, FK "メンションが書かれた投稿（posts.id）"
 *     string userId PK, FK "メンションされたユーザー（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   likes {
 *     string userId PK, FK "いいねしたユーザー（users.id）"
 *     string postId PK, FK "いいねされた投稿（posts.id）"
 *   }
 *   comments {
 *     string id PK "コメント ID"
 *     string postId FK "コメントされた投稿（posts.id）"
 *   }
 *   bookmarks {
 *     string userId PK, FK "ブックマークしたユーザー（users.id）"
 *     string postId PK, FK "ブックマークされた投稿（posts.id）"
 *   }
 * ```
 *
 * 取得の形（db.batch が 8 つの読み込みを 1 往復にまとめる）:
 *
 * ```mermaid
 * flowchart LR
 *   IN[postIds / authorIds / viewerId] --> B{db.batch / 1 RTT}
 *   B --> Q1[users WHERE id IN authorIds]
 *   B --> Q2[reposts COUNT GROUP BY postId]
 *   B --> Q3[reposts WHERE userId = 閲覧者]
 *   B --> Q4[mentions INNER JOIN users WHERE postId IN postIds]
 *   B --> Q5[likes COUNT GROUP BY postId]
 *   B --> Q6[likes WHERE userId = 閲覧者]
 *   B --> Q7[comments COUNT GROUP BY postId]
 *   B --> Q8[bookmarks WHERE userId = 閲覧者]
 * ```
 *
 * 発行される SQL（db.batch が 1 トランザクション内で配列順に 8 文を実行する。COUNT(*) に別名は付かず、
 * drizzle が count に詰め替える）:
 *
 * ```sql
 * -- 1. authors
 * SELECT id, username, fullName, profileImg FROM users WHERE id IN (?, ...);
 * -- 2. repostCounts
 * SELECT postId, COUNT(*) FROM reposts WHERE postId IN (?, ...) GROUP BY postId;
 * -- 3. repostedPostIds
 * SELECT postId FROM reposts WHERE (postId IN (?, ...) AND userId = ?);
 * -- 4. mentions
 * SELECT mentions.postId, users.id, users.username, users.fullName, users.profileImg
 * FROM mentions
 * INNER JOIN users ON users.id = mentions.userId
 * WHERE mentions.postId IN (?, ...)
 * ORDER BY users.usernameKey;
 * -- 5. likeCounts
 * SELECT postId, COUNT(*) FROM likes WHERE postId IN (?, ...) GROUP BY postId;
 * -- 6. likedPostIds
 * SELECT postId FROM likes WHERE (postId IN (?, ...) AND userId = ?);
 * -- 7. commentCounts
 * SELECT postId, COUNT(*) FROM comments WHERE postId IN (?, ...) GROUP BY postId;
 * -- 8. bookmarkedPostIds
 * SELECT postId FROM bookmarks WHERE (postId IN (?, ...) AND userId = ?);
 * ```
 *
 * @param input.postIds - 対象の投稿 ID
 * @param input.authorIds - 解決するユーザー ID（投稿者 authorId と、リポストした人 repostedById の和集合）
 * @param input.viewerId - 閲覧者のユーザー ID（リポスト・いいね・ブックマーク済みかの判定に使う）
 * @returns `{ authors, repostCounts, repostedPostIds, likeCounts, likedPostIds, commentCounts, bookmarkedPostIds,
 *   mentions }` を返す Effect。authors は users の行（id / username / fullName / profileImg）、
 *   repostCounts / likeCounts / commentCounts は `{ postId, count }`（0 件の投稿は出ない）、
 *   repostedPostIds / likedPostIds / bookmarkedPostIds は閲覧者がリポスト / いいね / ブックマーク済みの `{ postId }`、
 *   mentions は投稿ごとのメンションされたユーザー（postId / id / username / fullName / profileImg。ユーザー名の順）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readPostParts(input: z.infer<typeof ReadPostPartsInput>) {
  const { postIds, authorIds, viewerId } = input
  return Effect.tryPromise({
    try: async () => {
      const [
        authors,
        repostCounts,
        repostedPostIds,
        postMentions,
        likeCounts,
        likedPostIds,
        commentCounts,
        bookmarkedPostIds,
      ] = await db.batch([
        db
          .select({
            id: users.id,
            username: users.username,
            fullName: users.fullName,
            profileImg: users.profileImg,
          })
          .from(users)
          .where(inArray(users.id, authorIds)),
        db
          .select({ postId: reposts.postId, count: count() })
          .from(reposts)
          .where(inArray(reposts.postId, postIds))
          .groupBy(reposts.postId),
        db
          .select({ postId: reposts.postId })
          .from(reposts)
          .where(and(inArray(reposts.postId, postIds), eq(reposts.userId, viewerId))),
        db
          .select({
            postId: mentions.postId,
            id: users.id,
            username: users.username,
            fullName: users.fullName,
            profileImg: users.profileImg,
          })
          .from(mentions)
          .innerJoin(users, eq(users.id, mentions.userId))
          .where(inArray(mentions.postId, postIds))
          .orderBy(users.usernameKey),
        db
          .select({ postId: likes.postId, count: count() })
          .from(likes)
          .where(inArray(likes.postId, postIds))
          .groupBy(likes.postId),
        db
          .select({ postId: likes.postId })
          .from(likes)
          .where(and(inArray(likes.postId, postIds), eq(likes.userId, viewerId))),
        db
          .select({ postId: comments.postId, count: count() })
          .from(comments)
          .where(inArray(comments.postId, postIds))
          .groupBy(comments.postId),
        db
          .select({ postId: bookmarks.postId })
          .from(bookmarks)
          .where(and(inArray(bookmarks.postId, postIds), eq(bookmarks.userId, viewerId))),
      ])
      return {
        authors,
        repostCounts,
        repostedPostIds,
        likeCounts,
        likedPostIds,
        commentCounts,
        bookmarkedPostIds,
        mentions: postMentions,
      } as const
    },
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadPostImageKeysByAuthorInput = z
  .object({
    authorId: z
      .string()
      .meta({ description: '投稿者のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: '投稿者の投稿画像キーを読み込む入力',
    example: { authorId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ユーザーの投稿の画像キーをすべて読む。アカウント削除で、カスケードで posts が消える前に呼び、
 * あとで R2 の画像を消すのに使う。
 *
 * ```mermaid
 * erDiagram
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT img FROM posts WHERE (authorId = ? AND img IS NOT NULL)
 * ```
 *
 * @param input.authorId - 削除するユーザーの ID
 * @returns `{ img }` の配列を返す Effect（画像のない投稿は含まない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readPostImageKeysByAuthor(input: z.infer<typeof ReadPostImageKeysByAuthorInput>) {
  const { authorId } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({ img: posts.img })
        .from(posts)
        .where(and(eq(posts.authorId, authorId), isNotNull(posts.img)))
        .all(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadPostMetaInput = z
  .object({
    postId: z
      .string()
      .meta({ description: '対象の投稿 ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: '投稿のメタ情報を読み込む入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * 投稿の削除に要る最小限の列（id / authorId / img）だけを ID で読む。
 *
 * authorId は本人かどうかの判定（isPostAuthor）に、img は削除後の R2 の掃除に使う。
 *
 * ```mermaid
 * erDiagram
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, authorId, img FROM posts WHERE id = ?
 * ```
 *
 * @param input.postId - 削除しようとしている投稿の ID
 * @returns `{ id, authorId, img }` を返す Effect。見つからなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readPostMeta(input: z.infer<typeof ReadPostMetaInput>) {
  const { postId } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({ id: posts.id, authorId: posts.authorId, img: posts.img })
        .from(posts)
        .where(eq(posts.id, postId))
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const CreatePostInput = z
  .object({
    authorId: z
      .string()
      .meta({ description: '投稿者のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    text: z.union([z.string(), z.undefined()]).meta({
      description: '入力されたままの本文。',
      example: 'はじめての投稿です！',
    }),
    img: z.union([z.string(), z.undefined()]).meta({
      description: '添付画像のオブジェクトキー（添付があるときだけ）。',
      example: 'posts/po9a2b3c4d5e6f7g8h9i0j1k',
    }),
  })
  .readonly()
  .meta({
    description: '投稿を作成する入力',
    example: {
      authorId: 'tz4a98xxat96iws9zmbrgj3a',
      text: 'はじめての投稿です！',
      img: 'posts/po9a2b3c4d5e6f7g8h9i0j1k',
    },
  })

/**
 * posts に投稿を 1 件挿入する。id は cuid2 で自動発行する。
 *
 * text と img のどちらかは必ずある前提（チェックは usecase）。挿入した行を RETURNING でそのまま返すので、
 * 読み直しは要らない（戻り値の型も undefined を含まない）。
 *
 * ```mermaid
 * erDiagram
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL（id は JS 側の $defaultFn(cuid2)、createdAt / updatedAt は JS 側の現在時刻を `?` で
 * バインドする。text / img が undefined のときは `?` の代わりに NULL がそのまま入る）:
 *
 * ```sql
 * INSERT INTO posts (id, text, img, authorId, createdAt, updatedAt)
 * VALUES (?, ?, ?, ?, ?, ?) -- text / img: 渡さなければ NULL
 * RETURNING id, text, img, authorId, createdAt, updatedAt
 * ```
 *
 * @param input.authorId - 投稿者のユーザー ID（ログイン中のユーザー）
 * @param input.text - 本文（なければ undefined → NULL）
 * @param input.img - R2 に保存済みの画像キー（なければ undefined → NULL）
 * @returns 挿入した行（id / text / img / authorId / createdAt / updatedAt。readPost と同じ形）を返す Effect
 * @throws ForeignKeyConstraintError 投稿者のアカウントが削除済みのとき（authorId の外部キー違反。handler で → 404）
 * @throws DatabaseError それ以外で D1 へのクエリが失敗したとき（→ 503）
 */
export function createPost(input: z.infer<typeof CreatePostInput>) {
  return Effect.tryPromise({
    try: () =>
      db
        .insert(posts)
        .values(input)
        .returning({
          id: posts.id,
          text: posts.text,
          img: posts.img,
          authorId: posts.authorId,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
        })
        .get(),
    catch: (cause) =>
      // 外部キー違反（投稿者のアカウントが削除済み）は ForeignKeyConstraintError にする。drizzle は D1 の例外を cause に包んでいる。
      cause instanceof Error &&
      cause.cause instanceof Error &&
      cause.cause.message.includes('FOREIGN KEY constraint failed')
        ? new ForeignKeyConstraintError({ cause })
        : new DatabaseError({ cause }),
  })
}

const CreateMentionsInput = z
  .object({
    postId: z.string().meta({
      description: 'メンションが書かれた投稿の ID。',
      example: 'k9x2m4p7q1r8s3t6u0v5w2y8',
    }),
    authorId: z.string().meta({
      description: '投稿者のユーザー ID。通知の送り主になる。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    userIds: z
      .array(z.string())
      .readonly()
      .meta({
        description: 'メンションされたユーザーの ID の一覧（1〜10 件）。',
        example: ['xgse0sntpq34tdmc1qlu18dn'],
      }),
  })
  .readonly()
  .meta({
    description: 'メンションを作成する入力',
    example: {
      postId: 'k9x2m4p7q1r8s3t6u0v5w2y8',
      authorId: 'tz4a98xxat96iws9zmbrgj3a',
      userIds: ['xgse0sntpq34tdmc1qlu18dn'],
    },
  })

/**
 * 投稿のメンションと、メンションされた人への通知（type = mention）を、まとめて挿入する。
 *
 * mentions と notifications への 2 つの INSERT を db.batch で 1 往復・1 トランザクションにまとめるので、
 * メンションだけ・通知だけが残ることはない。通知は投稿者本人（自分へのメンション）には作らない。
 * 本人しかメンションされていなければ、発行するのは mentions への 1 文だけ。
 * userIds は空でないこと（空なら呼び出し側で打ち切る）。10 件までなので、D1 のパラメータ上限（100 個）に収まる。
 *
 * ```mermaid
 * erDiagram
 *   posts ||--o{ mentions : "postId"
 *   posts ||--o{ notifications : "postId（メンションされた投稿）"
 *   mentions {
 *     string postId PK, FK "メンションが書かれた投稿（posts.id）"
 *     string userId PK, FK "メンションされたユーザー（users.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   notifications {
 *     string id PK "通知 ID"
 *     string type "種類（mention）"
 *     boolean read "既読フラグ"
 *     string fromId FK "通知を発生させたユーザー（users.id）"
 *     string toId FK "宛先ユーザー（users.id）"
 *     string postId FK "通知のもとになった投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（db.batch が 1 トランザクション内で配列順に実行する。id は JS 側の $defaultFn(cuid2)、
 * read は既定値の false（0）、createdAt は JS 側の現在時刻を `?` でバインドする）:
 *
 * ```sql
 * -- 1. mentions（メンションされたユーザーごとに 1 行）
 * INSERT INTO mentions (postId, userId, createdAt)
 * VALUES (?, ?, ?), ...
 * ON CONFLICT DO NOTHING;
 * -- 2. notifications（投稿者本人を除く、メンションされたユーザーごとに 1 行。対象がいなければ発行しない）
 * INSERT INTO notifications (id, type, read, fromId, toId, postId, createdAt)
 * VALUES (?, ?, ?, ?, ?, ?, ?), ...
 * ON CONFLICT DO NOTHING;
 * ```
 *
 * @param input.postId - メンションが書かれた投稿の ID
 * @param input.authorId - 投稿者のユーザー ID（通知の送り主。本人へのメンションは通知しない）
 * @param input.userIds - メンションされたユーザーの ID（1〜10 件）
 * @returns 何も返さない Effect（void）
 * @throws ForeignKeyConstraintError 投稿かメンションされたユーザーが削除済みのとき（外部キー違反）
 * @throws DatabaseError それ以外で D1 へのクエリが失敗したとき
 */
export function createMentions(input: z.infer<typeof CreateMentionsInput>) {
  const { postId, authorId, userIds } = input
  return Effect.tryPromise({
    try: async () => {
      const insertMentions = db
        .insert(mentions)
        .values(userIds.map((userId) => ({ postId, userId }) as const))
        .onConflictDoNothing()
      const toIds = userIds.filter((userId) => userId !== authorId)
      if (toIds.length === 0) {
        await db.batch([insertMentions])
        return
      }
      await db.batch([
        insertMentions,
        db
          .insert(notifications)
          .values(
            toIds.map((toId) => ({ type: 'mention', fromId: authorId, toId, postId }) as const),
          )
          .onConflictDoNothing(),
      ])
    },
    catch: (cause) =>
      // 外部キー違反（投稿かメンションされたユーザーが削除済み）は ForeignKeyConstraintError にする。drizzle は D1 の例外を cause に包んでいる。
      cause instanceof Error &&
      cause.cause instanceof Error &&
      cause.cause.message.includes('FOREIGN KEY constraint failed')
        ? new ForeignKeyConstraintError({ cause })
        : new DatabaseError({ cause }),
  })
}

const DeletePostInput = z
  .object({
    postId: z
      .string()
      .meta({ description: '対象の投稿 ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({ description: '投稿を削除する入力', example: { postId: 'tz4a98xxat96iws9zmbrgj3a' } })

/**
 * 投稿を ID で 1 件削除する。対象がなくてもエラーにしない。
 *
 * 本人かどうかの確認と R2 の画像の掃除は usecase の責務（先に readPostMeta で authorId と img を読んでおく）。
 * この投稿へのリポスト・いいね・ブックマーク・コメント・メンション・投稿についての通知は ON DELETE CASCADE で一緒に消える。
 *
 * ```mermaid
 * erDiagram
 *   posts ||--o{ reposts : "ON DELETE CASCADE"
 *   posts ||--o{ mentions : "ON DELETE CASCADE"
 *   posts ||--o{ likes : "ON DELETE CASCADE"
 *   posts ||--o{ bookmarks : "ON DELETE CASCADE"
 *   posts ||--o{ comments : "ON DELETE CASCADE"
 *   posts ||--o{ notifications : "ON DELETE CASCADE（メンション・いいね・コメントの通知）"
 *   posts {
 *     string id PK "投稿 ID"
 *     string text "本文（なければ null）"
 *     string img "画像キー（なければ null）"
 *     string authorId FK "投稿者（users.id）"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 *   reposts {
 *     string userId PK, FK "リポストしたユーザー（users.id）"
 *     string postId PK, FK "リポストされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（子テーブルは FK の ON DELETE CASCADE で消えるので、発行するのはこの 1 文だけ）:
 *
 * ```sql
 * DELETE FROM posts WHERE id = ?
 * ```
 *
 * @param input.postId - 削除する投稿の ID
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function deletePost(input: z.infer<typeof DeletePostInput>) {
  const { postId } = input
  return Effect.tryPromise({
    try: () => db.delete(posts).where(eq(posts.id, postId)),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const CreateRepostInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    postId: z
      .string()
      .meta({ description: '対象の投稿 ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'リポストを作成する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', postId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * リポストを 1 件追加する。複合 PK (userId, postId) と ON CONFLICT DO NOTHING で冪等になる
 * （すでにリポスト済みでもエラーにしない）。
 *
 * ```mermaid
 * erDiagram
 *   reposts {
 *     string userId PK, FK "リポストしたユーザー（users.id）"
 *     string postId PK, FK "リポストされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（createdAt は JS 側の現在時刻を `?` でバインドする）:
 *
 * ```sql
 * INSERT INTO reposts (userId, postId, createdAt)
 * VALUES (?, ?, ?)
 * ON CONFLICT DO NOTHING
 * ```
 *
 * @param input.userId - リポストするユーザーの ID（ログイン中のユーザー）
 * @param input.postId - リポストする投稿の ID
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws ForeignKeyConstraintError 投稿かアカウントが削除済みのとき（postId / userId の外部キー違反。handler で → 404）
 * @throws DatabaseError それ以外で D1 へのクエリが失敗したとき（→ 503）
 */
export function createRepost(input: z.infer<typeof CreateRepostInput>) {
  const { userId, postId } = input
  return Effect.tryPromise({
    try: () => db.insert(reposts).values({ userId, postId }).onConflictDoNothing(),
    catch: (cause) =>
      // 外部キー違反（投稿かアカウントが削除済み）は ForeignKeyConstraintError にする。drizzle は D1 の例外を cause に包んでいる。
      cause instanceof Error &&
      cause.cause instanceof Error &&
      cause.cause.message.includes('FOREIGN KEY constraint failed')
        ? new ForeignKeyConstraintError({ cause })
        : new DatabaseError({ cause }),
  })
}

const DeleteRepostInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    postId: z
      .string()
      .meta({ description: '対象の投稿 ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'リポストを削除する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', postId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * リポストを 1 件取り消す。複合 PK で 1 行に特定でき、行がなければ何もしない（冪等）。
 *
 * ```mermaid
 * erDiagram
 *   reposts {
 *     string userId PK, FK "リポストしたユーザー（users.id）"
 *     string postId PK, FK "リポストされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * DELETE FROM reposts WHERE (userId = ? AND postId = ?)
 * ```
 *
 * @param input.userId - リポストを取り消すユーザーの ID（ログイン中のユーザー）
 * @param input.postId - 対象の投稿 ID
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function deleteRepost(input: z.infer<typeof DeleteRepostInput>) {
  const { userId, postId } = input
  return Effect.tryPromise({
    try: () =>
      db.delete(reposts).where(and(eq(reposts.userId, userId), eq(reposts.postId, postId))),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const CreateLikeInput = z
  .object({
    userId: z
      .string()
      .meta({ description: 'いいねするユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    postId: z
      .string()
      .meta({ description: 'いいねする投稿の ID。', example: 'k9x2m4p7q1r8s3t6u0v5w2y8' }),
    authorId: z.string().meta({
      description: '投稿者のユーザー ID。通知の宛先になる。',
      example: 'xgse0sntpq34tdmc1qlu18dn',
    }),
  })
  .readonly()
  .meta({
    description: 'いいねを作成する入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      postId: 'k9x2m4p7q1r8s3t6u0v5w2y8',
      authorId: 'xgse0sntpq34tdmc1qlu18dn',
    },
  })

/**
 * いいねを 1 件追加し、投稿者に通知（type = like）を送る。複合 PK (userId, postId) と ON CONFLICT DO NOTHING で
 * 冪等になる（すでにいいね済みでもエラーにしない）。
 *
 * likes と notifications への 2 つの INSERT を db.batch で 1 往復・1 トランザクションにまとめる。
 * 自分の投稿へのいいねでは通知を作らない（発行するのは likes への 1 文だけ）。
 * 通知は一意制約 `(fromId, toId, type, postId)` と ON CONFLICT DO NOTHING で、同じ投稿への同じ人のいいねにつき 1 件
 * （いいね → 取り消し → いいねを繰り返しても増えない）。
 *
 * ```mermaid
 * erDiagram
 *   posts ||--o{ likes : "postId"
 *   posts ||--o{ notifications : "postId（いいねされた投稿）"
 *   likes {
 *     string userId PK, FK "いいねしたユーザー（users.id）"
 *     string postId PK, FK "いいねされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 *   notifications {
 *     string id PK "通知 ID"
 *     string type "種類（like）"
 *     boolean read "既読フラグ"
 *     string fromId FK "いいねしたユーザー（users.id）"
 *     string toId FK "投稿者（users.id）"
 *     string postId FK "いいねされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（db.batch が 1 トランザクション内で配列順に実行する。id は JS 側の $defaultFn(cuid2)、
 * read は既定値の false（0）、createdAt は JS 側の現在時刻を `?` でバインドする）:
 *
 * ```sql
 * -- 1. likes
 * INSERT INTO likes (userId, postId, createdAt) VALUES (?, ?, ?) ON CONFLICT DO NOTHING;
 * -- 2. notifications（自分の投稿なら発行しない）
 * INSERT INTO notifications (id, type, read, fromId, toId, postId, createdAt)
 * VALUES (?, ?, ?, ?, ?, ?, ?)
 * ON CONFLICT DO NOTHING;
 * ```
 *
 * @param input.userId - いいねするユーザーの ID（ログイン中のユーザー）
 * @param input.postId - いいねする投稿の ID
 * @param input.authorId - 投稿者のユーザー ID（通知の宛先。本人なら通知しない）
 * @returns 何も返さない Effect（void）
 * @throws ForeignKeyConstraintError 投稿かアカウントが削除済みのとき（外部キー違反。handler で → 404）
 * @throws DatabaseError それ以外で D1 へのクエリが失敗したとき（→ 503）
 */
export function createLike(input: z.infer<typeof CreateLikeInput>) {
  const { userId, postId, authorId } = input
  return Effect.tryPromise({
    try: async () => {
      const insertLike = db.insert(likes).values({ userId, postId }).onConflictDoNothing()
      if (userId === authorId) {
        await db.batch([insertLike])
        return
      }
      await db.batch([
        insertLike,
        db
          .insert(notifications)
          .values({ type: 'like', fromId: userId, toId: authorId, postId })
          .onConflictDoNothing(),
      ])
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

const DeleteLikeInput = z
  .object({
    userId: z.string().meta({
      description: 'いいねを取り消すユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    postId: z
      .string()
      .meta({ description: '対象の投稿 ID。', example: 'k9x2m4p7q1r8s3t6u0v5w2y8' }),
  })
  .readonly()
  .meta({
    description: 'いいねを削除する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', postId: 'k9x2m4p7q1r8s3t6u0v5w2y8' },
  })

/**
 * いいねを 1 件取り消す。複合 PK で 1 行に特定でき、行がなければ何もしない（冪等）。
 * 送った通知は消さない（いいねを繰り返したときに通知が増えないよう、一意制約で 1 件に保つため）。
 *
 * ```mermaid
 * erDiagram
 *   likes {
 *     string userId PK, FK "いいねしたユーザー（users.id）"
 *     string postId PK, FK "いいねされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * DELETE FROM likes WHERE (userId = ? AND postId = ?)
 * ```
 *
 * @param input.userId - いいねを取り消すユーザーの ID（ログイン中のユーザー）
 * @param input.postId - 対象の投稿 ID
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function deleteLike(input: z.infer<typeof DeleteLikeInput>) {
  const { userId, postId } = input
  return Effect.tryPromise({
    try: () => db.delete(likes).where(and(eq(likes.userId, userId), eq(likes.postId, postId))),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const CreateBookmarkInput = z
  .object({
    userId: z.string().meta({
      description: 'ブックマークするユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    postId: z
      .string()
      .meta({ description: 'ブックマークする投稿の ID。', example: 'k9x2m4p7q1r8s3t6u0v5w2y8' }),
  })
  .readonly()
  .meta({
    description: 'ブックマークを作成する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', postId: 'k9x2m4p7q1r8s3t6u0v5w2y8' },
  })

/**
 * ブックマークを 1 件追加する。複合 PK (userId, postId) と ON CONFLICT DO NOTHING で冪等になる
 * （すでにブックマーク済みでもエラーにしない。ブックマークした日時も最初のまま）。通知は送らない。
 *
 * ```mermaid
 * erDiagram
 *   bookmarks {
 *     string userId PK, FK "ブックマークしたユーザー（users.id）"
 *     string postId PK, FK "ブックマークされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL（createdAt は JS 側の現在時刻を `?` でバインドする）:
 *
 * ```sql
 * INSERT INTO bookmarks (userId, postId, createdAt)
 * VALUES (?, ?, ?)
 * ON CONFLICT DO NOTHING
 * ```
 *
 * @param input.userId - ブックマークするユーザーの ID（ログイン中のユーザー）
 * @param input.postId - ブックマークする投稿の ID
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws ForeignKeyConstraintError 投稿かアカウントが削除済みのとき（外部キー違反。handler で → 404）
 * @throws DatabaseError それ以外で D1 へのクエリが失敗したとき（→ 503）
 */
export function createBookmark(input: z.infer<typeof CreateBookmarkInput>) {
  const { userId, postId } = input
  return Effect.tryPromise({
    try: () => db.insert(bookmarks).values({ userId, postId }).onConflictDoNothing(),
    catch: (cause) =>
      // 外部キー違反（投稿かアカウントが削除済み）は ForeignKeyConstraintError にする。drizzle は D1 の例外を cause に包んでいる。
      cause instanceof Error &&
      cause.cause instanceof Error &&
      cause.cause.message.includes('FOREIGN KEY constraint failed')
        ? new ForeignKeyConstraintError({ cause })
        : new DatabaseError({ cause }),
  })
}

const DeleteBookmarkInput = z
  .object({
    userId: z.string().meta({
      description: 'ブックマークを外すユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    postId: z
      .string()
      .meta({ description: '対象の投稿 ID。', example: 'k9x2m4p7q1r8s3t6u0v5w2y8' }),
  })
  .readonly()
  .meta({
    description: 'ブックマークを削除する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', postId: 'k9x2m4p7q1r8s3t6u0v5w2y8' },
  })

/**
 * ブックマークを 1 件外す。複合 PK で 1 行に特定でき、行がなければ何もしない（冪等）。
 *
 * ```mermaid
 * erDiagram
 *   bookmarks {
 *     string userId PK, FK "ブックマークしたユーザー（users.id）"
 *     string postId PK, FK "ブックマークされた投稿（posts.id）"
 *     datetime createdAt "作成日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * DELETE FROM bookmarks WHERE (userId = ? AND postId = ?)
 * ```
 *
 * @param input.userId - ブックマークを外すユーザーの ID（ログイン中のユーザー）
 * @param input.postId - 対象の投稿 ID
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function deleteBookmark(input: z.infer<typeof DeleteBookmarkInput>) {
  const { userId, postId } = input
  return Effect.tryPromise({
    try: () =>
      db.delete(bookmarks).where(and(eq(bookmarks.userId, userId), eq(bookmarks.postId, postId))),
    catch: (cause) => new DatabaseError({ cause }),
  })
}
