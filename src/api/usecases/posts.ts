import { createId } from '@paralleldrive/cuid2'
import { Effect, Result } from 'effect'
import * as z from 'zod'

import * as CursorDomain from '@/api/domain'
import * as MediaDomain from '@/api/domain'
import * as PostDomain from '@/api/domain'
import { BadRequestError, ForbiddenError, NotFoundError } from '@/api/errors'
import * as AuthService from '@/api/services'
import * as BucketService from '@/api/services'
import * as PostService from '@/api/services'
import * as UserService from '@/api/services'

const ReadPostsInput = z
  .object({
    feed: z
      .enum(['all', 'following', 'bookmarks'])
      .optional()
      .meta({ description: 'フィードの種類（all / following / bookmarks）。', example: 'all' }),
    authorUsername: z
      .string()
      .brand<'Username'>()
      .optional()
      .meta({ description: 'このアカウントの投稿だけに絞り込む。', example: 'alice' }),
    cursor: z.string().brand<'Cursor'>().optional().meta({
      description: '前のページのレスポンスの nextCursor。省略すると先頭から。',
      example: '2026-01-15T09:30:00.000+00:00_k9x2m4p7q1r8s3t6u0v5w2y8',
    }),
    rows: z.number().brand<'Rows'>().meta({ description: '1 ページあたりの件数。', example: 20 }),
    viewerId: z.string().brand<'UserId'>().meta({
      description:
        '閲覧者のユーザー ID。リポスト・いいね・ブックマーク済みかの判定と、feed=following / bookmarks の絞り込みに使う。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: '投稿一覧を読み込む入力',
    example: { rows: 20, viewerId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * フィードの投稿を 1 ページ分読み込み、投稿者やリポスト情報をつけて返す。
 *
 * 絞り込みの優先順は authorUsername → feed=following → feed=bookmarks → 全体フィード。
 * authorUsername のユーザーが存在しないときはエラーにせず空のページを返す。
 * 次のページのカーソルは、1 ページ分ちょうど取れたときだけ作る（それより少なければ、もう次はない）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readPosts
 *   participant A as AuthService (D1)
 *   participant S as PostService (D1)
 *   Note over U: cursor を parseCursor で読む（形は入口で確かめ済み）
 *   alt authorUsername あり
 *     U->>A: readUserByUsername
 *     alt ユーザーがいる
 *       A-->>U: author
 *       U->>S: readPostsByAuthor
 *     else いない
 *       Note over U: baseRecords = []
 *     end
 *   else feed = following
 *     U->>S: readFollowingPosts（フォロー中のユーザーの投稿）
 *   else feed = bookmarks
 *     U->>S: readBookmarkedPosts（自分がブックマークした投稿。ブックマークした新しい順）
 *   else 既定
 *     U->>S: readPosts（全体フィード）
 *   end
 *   S-->>U: baseRecords
 *   opt baseRecords が空でない
 *     U->>S: readPostParts
 *     S-->>U: parts（投稿者・リポストした人 / リポスト・いいね・コメントの数 / 閲覧者がリポスト・いいね・ブックマーク済みか / メンションされたユーザー）
 *   end
 *   Note over U: makePosts で組み立て
 * ```
 *
 * @param input.feed - `all` / `following` / `bookmarks`。省略時は全体（任意）
 * @param input.authorUsername - このユーザーの投稿だけに絞る（任意）
 * @param input.cursor - 前のページの nextCursor。任意
 * @param input.rows - 1 ページの件数
 * @param input.viewerId - 閲覧者。following / bookmarks の絞り込みと、リポスト・いいね・ブックマーク済みの判定に使う
 * @returns `{ items, nextCursor }`。items は組み立て済みの投稿（画像は配信 URL に変換済み、新しい順）、
 *   nextCursor は次のページのカーソル（もうなければ null）
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readPosts(input: z.infer<typeof ReadPostsInput>) {
  return Effect.gen(function* () {
    const { feed, authorUsername, cursor, rows: limit, viewerId } = input
    const page = {
      limit,
      cursor: cursor === undefined ? undefined : CursorDomain.parseCursor({ cursor }),
    } as const
    const baseRecords = yield* Effect.gen(function* () {
      if (authorUsername !== undefined) {
        const author = yield* AuthService.readUserByUsername({ username: authorUsername })
        return author !== undefined
          ? yield* PostService.readPostsByAuthor({ authorId: author.id, ...page })
          : []
      }
      if (feed === 'following') {
        return yield* PostService.readFollowingPosts({ viewerId, ...page })
      }
      if (feed === 'bookmarks') {
        return yield* PostService.readBookmarkedPosts({ viewerId, ...page })
      }
      return yield* PostService.readPosts(page)
    })
    const postIds = baseRecords.map((value) => value.id)
    const userIds = [
      ...new Set([
        ...baseRecords.map((value) => value.authorId),
        ...baseRecords.map((value) => value.repostedById).filter((id) => id !== null),
      ]),
    ]
    const parts =
      baseRecords.length === 0
        ? {
            authors: [],
            repostCounts: [],
            repostedPostIds: [],
            likeCounts: [],
            likedPostIds: [],
            commentCounts: [],
            bookmarkedPostIds: [],
            mentions: [],
          }
        : yield* PostService.readPostParts({ postIds, authorIds: userIds, viewerId })
    return {
      items: PostDomain.makePosts({ posts: baseRecords, postParts: parts }),
      nextCursor: CursorDomain.makeNextCursor({
        rows: baseRecords.map((row) => ({ sortAt: row.feedSortAt, id: row.id }) as const),
        limit,
      }),
    } as const
  })
}

const ReadPostInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: '投稿 ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    viewerId: z.string().brand<'UserId'>().meta({
      description:
        '閲覧者のユーザー ID。結果はこのログイン中ユーザーの視点（リポスト済みか）で組み立てる。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: '投稿を 1 件読み込む入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a', viewerId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * 投稿を 1 件読み込み、投稿者やリポスト情報をつけて返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readPost
 *   participant S as PostService (D1)
 *   U->>S: readPost
 *   alt 見つかった
 *     S-->>U: baseRecord
 *     U->>S: readPostParts
 *     S-->>U: parts
 *     Note over U: makePost で組み立て（投稿者を解決できず undefined なら NotFoundError）
 *   else 見つからない
 *     S-->>U: なし
 *     U-->>U: NotFoundError
 *   end
 * ```
 *
 * @param input.postId - 読み込む投稿の ID
 * @param input.viewerId - 閲覧者。リポスト済みの判定に使う
 * @returns 組み立て済みの投稿（画像は配信 URL に変換済み）
 * @throws NotFoundError 投稿が存在しないとき。読み込みの途中で投稿者のアカウントが削除されたときも含む（→ 404）
 * @throws DatabaseError D1 の読み込みに失敗したとき（→ 503）
 */
export function readPost(input: z.infer<typeof ReadPostInput>) {
  return Effect.gen(function* () {
    const { postId, viewerId } = input
    const baseRecord = yield* PostService.readPost({ postId })
    if (baseRecord === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    const parts = yield* PostService.readPostParts({
      postIds: [baseRecord.id],
      authorIds: [baseRecord.authorId],
      viewerId,
    })
    const post = PostDomain.makePost({ post: baseRecord, postParts: parts })
    if (post === undefined) {
      // 読み込みの途中で投稿者のアカウントが削除された
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    return post
  })
}

const CreatePostInput = z
  .object({
    authorId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '投稿者のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    text: z
      .string()
      .exactOptional()
      .meta({ description: '入力されたままの本文。', example: 'はじめての投稿です！' }),
    img: z.file().exactOptional().meta({ description: '添付画像ファイル（任意）。' }),
  })
  .readonly()
  .meta({
    description: '投稿を作成する入力',
    example: { authorId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * 投稿を作成し、組み立てた投稿を返す。本文か画像のどちらかは必須（空文字の本文は「なし」とみなす）。
 *
 * 画像は先に R2 へ保存する。そのあと D1 への書き込みが失敗したら、孤立しないよう画像を消す（補償。
 * 消すのに失敗してもログに残すだけで、元のエラーを返す）。挿入した行は RETURNING でそのまま受け取るので、読み直さない。
 *
 * 本文に `@ユーザー名` があれば、実在するユーザーをメンションとして記録し、自分以外には通知を送る
 * （メンションが 10 人を超える本文は、入口の検証が 422 で弾くので届かない）。
 * メンションの記録に失敗してもログに残すだけで、投稿自体は成功として扱う（その投稿ではメンションがリンクにならず、通知も届かない）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createPost
 *   participant R2 as BucketService (R2)
 *   participant S as PostService (D1)
 *   participant US as UserService (D1)
 *   Note over U: 本文も画像もなければ BadRequestError
 *   opt 画像あり
 *     U->>R2: updateBucket（key = makeMediaKey('posts')）
 *     alt 保存成功
 *       R2-->>U: 保存完了
 *     else 失敗
 *       R2-->>U: StorageError
 *     end
 *   end
 *   U->>S: createPost（INSERT … RETURNING）
 *   alt 成功
 *     S-->>U: 挿入した行（id / text / img / authorId / createdAt / updatedAt）
 *   else 失敗（Result.isFailure で補償）
 *     U->>R2: deleteBucket で画像を巻き戻す（失敗はログだけ）
 *     Note over U: 同じエラーで失敗する<br/>投稿者のアカウントが削除済みなら ForeignKeyConstraintError、それ以外は DatabaseError
 *   end
 *   Note over U: parseMentions で本文の @ユーザー名 を読み取る
 *   opt メンションあり
 *     U->>US: readUserIdsByUsernameKeys（実在するユーザーだけ残す）
 *     US-->>U: mentionedUsers
 *     opt 実在するユーザーがいる
 *       U->>S: createMentions（mentions と、自分以外への通知を 1 回の batch で挿入）
 *     end
 *     Note over U,S: メンションの失敗は logError で握りつぶす（投稿自体は成功）
 *   end
 *   U->>S: readPostParts
 *   Note over U: makePost で組み立て
 * ```
 *
 * @param input.authorId - 投稿者 = ログイン中ユーザー
 * @param input.text - 本文。任意
 * @param input.img - 添付画像ファイル。任意
 * @returns 作成した投稿（画像は配信 URL に変換済み）
 * @throws BadRequestError 本文も画像もないとき（→ 400）
 * @throws StorageError 画像を R2 に保存できなかったとき（→ 503）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503。メンションの失敗は含まない）
 * @throws ForeignKeyConstraintError 投稿者のアカウントが削除済みのとき（JWT がまだ有効な別の端末から投稿した場合など。→ 404）
 * @throws NotFoundError 作成の直後に投稿者のアカウントが削除されたとき（→ 404）
 */
export function createPost(input: z.infer<typeof CreatePostInput>) {
  return Effect.gen(function* () {
    const { authorId, text, img } = input
    if (text === undefined && img === undefined) {
      return yield* Effect.fail(
        new BadRequestError({ message: '本文を入力するか画像を添付してください' }),
      )
    }
    const imgKey =
      img !== undefined ? MediaDomain.makeMediaKey({ prefix: 'posts', id: createId() }) : undefined
    if (img !== undefined && imgKey !== undefined) {
      yield* BucketService.updateBucket({
        key: imgKey,
        value: img,
        options: { httpMetadata: { contentType: img.type } },
      })
    }
    const created = yield* Effect.result(PostService.createPost({ authorId, text, img: imgKey }))
    if (Result.isFailure(created)) {
      if (imgKey !== undefined) {
        yield* BucketService.deleteBucket({ key: imgKey }).pipe(
          Effect.catch((error) => Effect.logError('r2 delete failed', error.cause)),
        )
      }
      return yield* Effect.fail(created.failure)
    }
    const record = created.success
    const usernameKeys = record.text === null ? [] : PostDomain.parseMentions({ text: record.text })
    if (usernameKeys.length > 0) {
      yield* Effect.gen(function* () {
        const mentionedUsers = yield* UserService.readUserIdsByUsernameKeys({ usernameKeys })
        if (mentionedUsers.length > 0) {
          yield* PostService.createMentions({
            postId: record.id,
            authorId,
            userIds: mentionedUsers.map((user) => user.id),
          })
        }
      }).pipe(Effect.catch((error) => Effect.logError('mention failed', error.cause)))
    }
    const parts = yield* PostService.readPostParts({
      postIds: [record.id],
      authorIds: [record.authorId],
      viewerId: authorId,
    })
    const post = PostDomain.makePost({ post: record, postParts: parts })
    if (post === undefined) {
      // 読み込みの途中で投稿者のアカウントが削除された
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    return post
  })
}

const DeletePostInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: '投稿 ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: '投稿を削除する入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * 投稿を削除する。削除できるのは投稿者本人だけ。添付画像があれば R2 からも消す。
 *
 * 投稿についたリポストは D1 のカスケードで消える。R2 の削除はベストエフォートで、失敗しても
 * ログに残すだけで削除自体は成功として扱う。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deletePost
 *   participant S as PostService (D1)
 *   participant R2 as BucketService (R2)
 *   U->>S: readPostMeta
 *   S-->>U: postMeta（authorId / img）
 *   alt 存在しない
 *     U-->>U: NotFoundError
 *   else 本人の投稿ではない
 *     U-->>U: ForbiddenError
 *   else 本人の投稿
 *     U->>S: deletePost
 *     opt 画像あり
 *       U->>R2: deleteBucket（ベストエフォート。失敗はログだけ）
 *     end
 *   end
 * ```
 *
 * @param input.postId - 削除する投稿の ID
 * @param input.userId - 操作するユーザー = ログイン中ユーザー
 * @returns なし（void）
 * @throws NotFoundError 投稿が存在しないとき（→ 404）
 * @throws ForbiddenError 投稿者本人ではないとき（→ 403）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function deletePost(input: z.infer<typeof DeletePostInput>) {
  return Effect.gen(function* () {
    const { postId, userId } = input
    const postMeta = yield* PostService.readPostMeta({ postId })
    if (postMeta === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    if (!PostDomain.isPostAuthor({ authorId: postMeta.authorId, userId })) {
      return yield* Effect.fail(new ForbiddenError({ message: '自分の投稿のみ削除できます' }))
    }
    yield* PostService.deletePost({ postId })
    if (postMeta.img !== null) {
      yield* BucketService.deleteBucket({ key: postMeta.img }).pipe(
        Effect.catch((error) => Effect.logError('r2 delete failed', error.cause)),
      )
    }
  })
}

const CreateRepostInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: '投稿 ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'リポストを作成する入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * 投稿をリポストし、リポスト後の投稿を返す。すでにリポスト済みなら何もしない（冪等）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createRepost
 *   participant S as PostService (D1)
 *   U->>S: readPost
 *   alt 見つからない
 *     S-->>U: なし
 *     U-->>U: NotFoundError
 *   else 見つかった
 *     S-->>U: baseRecord
 *     U->>S: createRepost（ON CONFLICT DO NOTHING）
 *     Note over U: 直前に投稿か自分のアカウントが削除されていれば ForeignKeyConstraintError で失敗する
 *     U->>S: readPostParts
 *     S-->>U: parts（リポスト数・リポスト済みは更新後の値）
 *     Note over U: makePost で組み立て（投稿者を解決できず undefined なら NotFoundError）
 *   end
 * ```
 *
 * @param input.postId - リポストする投稿の ID
 * @param input.userId - リポストするユーザー = ログイン中ユーザー
 * @returns リポスト後の投稿（リポスト数とリポスト済みフラグが反映されている）
 * @throws NotFoundError 投稿が存在しないとき。読み込みの途中で投稿者のアカウントが削除されたときも含む（→ 404）
 * @throws ForeignKeyConstraintError 書き込みの直前に投稿か自分のアカウントが削除されたとき（→ 404）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function createRepost(input: z.infer<typeof CreateRepostInput>) {
  return Effect.gen(function* () {
    const { postId, userId } = input
    const baseRecord = yield* PostService.readPost({ postId })
    if (baseRecord === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    yield* PostService.createRepost({ userId, postId })
    const parts = yield* PostService.readPostParts({
      postIds: [baseRecord.id],
      authorIds: [baseRecord.authorId],
      viewerId: userId,
    })
    const post = PostDomain.makePost({ post: baseRecord, postParts: parts })
    if (post === undefined) {
      // 読み込みの途中で投稿者のアカウントが削除された
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    return post
  })
}

const DeleteRepostInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: '投稿 ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'リポストを削除する入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * リポストを取り消し、取り消し後の投稿を返す。リポストしていなければ何もしない（冪等）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteRepost
 *   participant S as PostService (D1)
 *   U->>S: readPost
 *   alt 見つからない
 *     S-->>U: なし
 *     U-->>U: NotFoundError
 *   else 見つかった
 *     S-->>U: baseRecord
 *     U->>S: deleteRepost
 *     U->>S: readPostParts
 *     S-->>U: parts（リポスト数・リポスト済みは更新後の値）
 *     Note over U: makePost で組み立て（投稿者を解決できず undefined なら NotFoundError）
 *   end
 * ```
 *
 * @param input.postId - 対象の投稿の ID
 * @param input.userId - リポストを取り消すユーザー = ログイン中ユーザー
 * @returns 取り消し後の投稿（リポスト数とリポスト済みフラグが反映されている）
 * @throws NotFoundError 投稿が存在しないとき。読み込みの途中で投稿者のアカウントが削除されたときも含む（→ 404）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function deleteRepost(input: z.infer<typeof DeleteRepostInput>) {
  return Effect.gen(function* () {
    const { postId, userId } = input
    const baseRecord = yield* PostService.readPost({ postId })
    if (baseRecord === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    yield* PostService.deleteRepost({ userId, postId })
    const parts = yield* PostService.readPostParts({
      postIds: [baseRecord.id],
      authorIds: [baseRecord.authorId],
      viewerId: userId,
    })
    const post = PostDomain.makePost({ post: baseRecord, postParts: parts })
    if (post === undefined) {
      // 読み込みの途中で投稿者のアカウントが削除された
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    return post
  })
}

const CreateLikeInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: '投稿 ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'いいねを作成する入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * 投稿にいいねし、いいね後の投稿を返す。すでにいいね済みなら何もしない（冪等）。
 * 自分以外の投稿なら、投稿者に通知（type = like）を送る（同じ投稿へのいいねの通知は 1 人につき 1 件）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createLike
 *   participant S as PostService (D1)
 *   U->>S: readPost
 *   alt 見つからない
 *     S-->>U: なし
 *     U-->>U: NotFoundError
 *   else 見つかった
 *     S-->>U: baseRecord（authorId = 通知の宛先）
 *     U->>S: createLike（likes と、自分以外への通知を 1 回の batch で挿入。ON CONFLICT DO NOTHING）
 *     Note over U: 直前に投稿か自分のアカウントが削除されていれば ForeignKeyConstraintError で失敗する
 *     U->>S: readPostParts
 *     S-->>U: parts（いいね数・いいね済みは更新後の値）
 *     Note over U: makePost で組み立て（投稿者を解決できず undefined なら NotFoundError）
 *   end
 * ```
 *
 * @param input.postId - いいねする投稿の ID
 * @param input.userId - いいねするユーザー = ログイン中ユーザー
 * @returns いいね後の投稿（いいね数といいね済みフラグが反映されている）
 * @throws NotFoundError 投稿が存在しないとき。読み込みの途中で投稿者のアカウントが削除されたときも含む（→ 404）
 * @throws ForeignKeyConstraintError 書き込みの直前に投稿か自分のアカウントが削除されたとき（→ 404）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function createLike(input: z.infer<typeof CreateLikeInput>) {
  return Effect.gen(function* () {
    const { postId, userId } = input
    const baseRecord = yield* PostService.readPost({ postId })
    if (baseRecord === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    yield* PostService.createLike({ userId, postId, authorId: baseRecord.authorId })
    const parts = yield* PostService.readPostParts({
      postIds: [baseRecord.id],
      authorIds: [baseRecord.authorId],
      viewerId: userId,
    })
    const post = PostDomain.makePost({ post: baseRecord, postParts: parts })
    if (post === undefined) {
      // 読み込みの途中で投稿者のアカウントが削除された
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    return post
  })
}

const DeleteLikeInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: '投稿 ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'いいねを削除する入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * いいねを取り消し、取り消し後の投稿を返す。いいねしていなければ何もしない（冪等）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteLike
 *   participant S as PostService (D1)
 *   U->>S: readPost
 *   alt 見つからない
 *     S-->>U: なし
 *     U-->>U: NotFoundError
 *   else 見つかった
 *     S-->>U: baseRecord
 *     U->>S: deleteLike
 *     U->>S: readPostParts
 *     S-->>U: parts（いいね数・いいね済みは更新後の値）
 *     Note over U: makePost で組み立て（投稿者を解決できず undefined なら NotFoundError）
 *   end
 * ```
 *
 * @param input.postId - 対象の投稿の ID
 * @param input.userId - いいねを取り消すユーザー = ログイン中ユーザー
 * @returns 取り消し後の投稿（いいね数といいね済みフラグが反映されている）
 * @throws NotFoundError 投稿が存在しないとき。読み込みの途中で投稿者のアカウントが削除されたときも含む（→ 404）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function deleteLike(input: z.infer<typeof DeleteLikeInput>) {
  return Effect.gen(function* () {
    const { postId, userId } = input
    const baseRecord = yield* PostService.readPost({ postId })
    if (baseRecord === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    yield* PostService.deleteLike({ userId, postId })
    const parts = yield* PostService.readPostParts({
      postIds: [baseRecord.id],
      authorIds: [baseRecord.authorId],
      viewerId: userId,
    })
    const post = PostDomain.makePost({ post: baseRecord, postParts: parts })
    if (post === undefined) {
      // 読み込みの途中で投稿者のアカウントが削除された
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    return post
  })
}

const CreateBookmarkInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: '投稿 ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'ブックマークを作成する入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * 投稿をブックマークし、ブックマーク後の投稿を返す。すでにブックマーク済みなら何もしない（冪等）。通知は送らない。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as createBookmark
 *   participant S as PostService (D1)
 *   U->>S: readPost
 *   alt 見つからない
 *     S-->>U: なし
 *     U-->>U: NotFoundError
 *   else 見つかった
 *     S-->>U: baseRecord
 *     U->>S: createBookmark（ON CONFLICT DO NOTHING）
 *     Note over U: 直前に投稿か自分のアカウントが削除されていれば ForeignKeyConstraintError で失敗する
 *     U->>S: readPostParts
 *     S-->>U: parts（ブックマーク済みは更新後の値）
 *     Note over U: makePost で組み立て（投稿者を解決できず undefined なら NotFoundError）
 *   end
 * ```
 *
 * @param input.postId - ブックマークする投稿の ID
 * @param input.userId - ブックマークするユーザー = ログイン中ユーザー
 * @returns ブックマーク後の投稿（ブックマーク済みフラグが反映されている）
 * @throws NotFoundError 投稿が存在しないとき。読み込みの途中で投稿者のアカウントが削除されたときも含む（→ 404）
 * @throws ForeignKeyConstraintError 書き込みの直前に投稿か自分のアカウントが削除されたとき（→ 404）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function createBookmark(input: z.infer<typeof CreateBookmarkInput>) {
  return Effect.gen(function* () {
    const { postId, userId } = input
    const baseRecord = yield* PostService.readPost({ postId })
    if (baseRecord === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    yield* PostService.createBookmark({ userId, postId })
    const parts = yield* PostService.readPostParts({
      postIds: [baseRecord.id],
      authorIds: [baseRecord.authorId],
      viewerId: userId,
    })
    const post = PostDomain.makePost({ post: baseRecord, postParts: parts })
    if (post === undefined) {
      // 読み込みの途中で投稿者のアカウントが削除された
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    return post
  })
}

const DeleteBookmarkInput = z
  .object({
    postId: z.string().brand<'PostId'>().meta({
      description: '投稿 ID（サーバー発行の cuid2、英数字 24 文字）。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    userId: z
      .string()
      .brand<'UserId'>()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: 'ブックマークを削除する入力',
    example: { postId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ブックマークを外し、外したあとの投稿を返す。ブックマークしていなければ何もしない（冪等）。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as deleteBookmark
 *   participant S as PostService (D1)
 *   U->>S: readPost
 *   alt 見つからない
 *     S-->>U: なし
 *     U-->>U: NotFoundError
 *   else 見つかった
 *     S-->>U: baseRecord
 *     U->>S: deleteBookmark
 *     U->>S: readPostParts
 *     S-->>U: parts（ブックマーク済みは更新後の値）
 *     Note over U: makePost で組み立て（投稿者を解決できず undefined なら NotFoundError）
 *   end
 * ```
 *
 * @param input.postId - 対象の投稿の ID
 * @param input.userId - ブックマークを外すユーザー = ログイン中ユーザー
 * @returns 外したあとの投稿（ブックマーク済みフラグが反映されている）
 * @throws NotFoundError 投稿が存在しないとき。読み込みの途中で投稿者のアカウントが削除されたときも含む（→ 404）
 * @throws DatabaseError D1 の読み書きに失敗したとき（→ 503）
 */
export function deleteBookmark(input: z.infer<typeof DeleteBookmarkInput>) {
  return Effect.gen(function* () {
    const { postId, userId } = input
    const baseRecord = yield* PostService.readPost({ postId })
    if (baseRecord === undefined) {
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    yield* PostService.deleteBookmark({ userId, postId })
    const parts = yield* PostService.readPostParts({
      postIds: [baseRecord.id],
      authorIds: [baseRecord.authorId],
      viewerId: userId,
    })
    const post = PostDomain.makePost({ post: baseRecord, postParts: parts })
    if (post === undefined) {
      // 読み込みの途中で投稿者のアカウントが削除された
      return yield* Effect.fail(new NotFoundError({ message: '投稿が見つかりません' }))
    }
    return post
  })
}
