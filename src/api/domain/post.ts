import * as z from 'zod'

import * as MediaDomain from './media'
import * as UserDomain from './user'

const MakePostsInput = z
  .object({
    posts: z
      .array(
        z
          .object({
            id: z.string(),
            text: z.string().nullable(),
            img: z.string().nullable(),
            authorId: z.string(),
            createdAt: z.date(),
            updatedAt: z.date(),
            repostedById: z.string().nullable(),
          })
          .readonly(),
      )
      .readonly()
      .meta({ description: '組み立て対象の投稿行の一覧。' }),
    postParts: z
      .object({
        authors: z
          .array(
            z
              .object({
                id: z.string(),
                username: z.string(),
                fullName: z.string(),
                profileImg: z.string().nullable(),
              })
              .readonly(),
          )
          .readonly(),
        repostCounts: z
          .array(z.object({ postId: z.string(), count: z.number() }).readonly())
          .readonly(),
        repostedPostIds: z.array(z.object({ postId: z.string() }).readonly()).readonly(),
        likeCounts: z
          .array(z.object({ postId: z.string(), count: z.number() }).readonly())
          .readonly(),
        likedPostIds: z.array(z.object({ postId: z.string() }).readonly()).readonly(),
        commentCounts: z
          .array(z.object({ postId: z.string(), count: z.number() }).readonly())
          .readonly(),
        bookmarkedPostIds: z.array(z.object({ postId: z.string() }).readonly()).readonly(),
        mentions: z
          .array(
            z
              .object({
                postId: z.string(),
                id: z.string(),
                username: z.string(),
                fullName: z.string(),
                profileImg: z.string().nullable(),
              })
              .readonly(),
          )
          .readonly(),
      })
      .readonly()
      .meta({
        description:
          '投稿の組み立てに使う付随データ一式。投稿ごとではなく 1 回でまとめて取得する。',
        example: {
          authors: [
            {
              id: 'tz4a98xxat96iws9zmbrgj3a',
              username: 'alice',
              fullName: 'Alice',
              profileImg: null,
            },
          ],
          repostCounts: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8', count: 3 }],
          repostedPostIds: [],
          likeCounts: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8', count: 12 }],
          likedPostIds: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8' }],
          commentCounts: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8', count: 2 }],
          bookmarkedPostIds: [],
          mentions: [],
        },
      }),
  })
  .readonly()
  .meta({
    description: '投稿一覧を組み立てる入力',
    example: {
      posts: [],
      postParts: {
        authors: [],
        repostCounts: [],
        repostedPostIds: [],
        likeCounts: [],
        likedPostIds: [],
        commentCounts: [],
        bookmarkedPostIds: [],
        mentions: [],
      },
    },
  })

/**
 * 投稿の行の配列を、readPostParts で取った付随データと突き合わせて、レスポンス用の投稿一覧にする。
 * D1 には触れない純粋関数。
 *
 * 投稿者は行の authorId で、リポストした人は repostedById で authors から引く。
 * 呼び出し側が `authorId ∪ repostedById` を readPostParts の authorIds に渡し、FK がカスケードする限り、
 * この参照は外れない。それでも外れた行は **空のユーザーで埋めずに捨てる** ので、存在しない投稿者
 * （username も fullName も空）がレスポンスに出ることはない。外れたときは、一覧では行が落ち、
 * 単体（makePost）では undefined が返り、usecase が NotFoundError（→ 404）にする。
 * 一覧で行が落ちても、nextCursor は落とす前の行から作るので、ページ送りはずれない。
 *
 * - text / img が null の投稿は、そのキー自体を出力に含めない
 * - img は配信 URL（`/api/media/...`）に変換する
 * - repostCount は repostCounts にない投稿なら 0、reposted は閲覧者がリポスト済みなら true
 * - likeCount / commentCount も同じく、likeCounts / commentCounts にない投稿なら 0
 * - liked / bookmarked は、閲覧者がいいね済み / ブックマーク済みなら true
 * - repostedBy はリポスト経由で並んだ行（repostedById がある行）にだけ付く
 * - mentions はその投稿でメンションされたユーザー（postParts.mentions の順のまま。なければ空配列）
 *
 * @param input.posts - 投稿の行（readPosts / readPostsByAuthor / readFollowingPosts などの結果）
 * @param input.postParts - authors（投稿者とリポストした人）/ repostCounts（投稿ごとのリポスト数）/
 *   repostedPostIds（閲覧者がリポスト済みの投稿 ID）/ likeCounts（投稿ごとのいいね数）/
 *   likedPostIds（閲覧者がいいね済みの投稿 ID）/ commentCounts（投稿ごとのコメント数）/
 *   bookmarkedPostIds（閲覧者がブックマーク済みの投稿 ID）/ mentions（投稿ごとの、メンションされたユーザー）
 * @returns レスポンス用の投稿の配列（入力の順を保つ。投稿者を解決できない行は除く）
 *
 * @example
 * ```ts
 * makePosts({
 *   posts: [
 *     {
 *       id: 'k9x2m4p7q1r8s3t6u0v5w2y8',
 *       text: 'はじめての投稿です！',
 *       img: null,
 *       authorId: 'tz4a98xxat96iws9zmbrgj3a',
 *       createdAt: new Date('2026-01-15T09:30:00.000Z'),
 *       updatedAt: new Date('2026-01-15T09:30:00.000Z'),
 *       repostedById: null,
 *     },
 *   ],
 *   postParts: {
 *     authors: [{ id: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice', fullName: 'Alice', profileImg: null }],
 *     repostCounts: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8', count: 3 }],
 *     repostedPostIds: [],
 *     likeCounts: [],
 *     likedPostIds: [],
 *     commentCounts: [],
 *     bookmarkedPostIds: [],
 *     mentions: [],
 *   },
 * })
 * // => [{
 * //   id: 'k9x2m4p7q1r8s3t6u0v5w2y8',
 * //   text: 'はじめての投稿です！',
 * //   author: { id: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice', fullName: 'Alice', profileImg: null },
 * //   repostCount: 3,
 * //   reposted: false,
 * //   likeCount: 0,
 * //   liked: false,
 * //   commentCount: 0,
 * //   bookmarked: false,
 * //   mentions: [],
 * //   createdAt: Date(2026-01-15T09:30:00.000Z),
 * //   updatedAt: Date(2026-01-15T09:30:00.000Z),
 * // }]
 * ```
 */
export function makePosts(input: z.infer<typeof MakePostsInput>) {
  const { posts, postParts } = input
  const authorById = new Map(postParts.authors.map((author) => [author.id, author] as const))
  const repostCountByPostId = new Map(
    postParts.repostCounts.map((repost) => [repost.postId, repost.count] as const),
  )
  const repostedPostIds = new Set(postParts.repostedPostIds.map((repost) => repost.postId))
  const likeCountByPostId = new Map(
    postParts.likeCounts.map((like) => [like.postId, like.count] as const),
  )
  const likedPostIds = new Set(postParts.likedPostIds.map((like) => like.postId))
  const commentCountByPostId = new Map(
    postParts.commentCounts.map((comment) => [comment.postId, comment.count] as const),
  )
  const bookmarkedPostIds = new Set(postParts.bookmarkedPostIds.map((bookmark) => bookmark.postId))
  const mentionsByPostId = Map.groupBy(postParts.mentions, (mention) => mention.postId)
  return posts.flatMap((post) => {
    const author = authorById.get(post.authorId)
    if (author === undefined) return [] as const
    const repostedBy = post.repostedById === null ? undefined : authorById.get(post.repostedById)
    return [
      {
        id: post.id,
        ...(post.text !== null ? { text: post.text } : {}),
        ...(post.img !== null ? { img: MediaDomain.makeMediaUrl({ key: post.img }) } : {}),
        author: UserDomain.makeUserSummary(author),
        repostCount: repostCountByPostId.get(post.id) ?? 0,
        reposted: repostedPostIds.has(post.id),
        likeCount: likeCountByPostId.get(post.id) ?? 0,
        liked: likedPostIds.has(post.id),
        commentCount: commentCountByPostId.get(post.id) ?? 0,
        bookmarked: bookmarkedPostIds.has(post.id),
        ...(repostedBy !== undefined ? { repostedBy: UserDomain.makeUserSummary(repostedBy) } : {}),
        mentions: (mentionsByPostId.get(post.id) ?? []).map((mention) =>
          UserDomain.makeUserSummary(mention),
        ),
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
      },
    ] as const
  })
}

const MakePostInput = z
  .object({
    post: z
      .object({
        id: z.string(),
        text: z.string().nullable(),
        img: z.string().nullable(),
        authorId: z.string(),
        createdAt: z.date(),
        updatedAt: z.date(),
      })
      .readonly()
      .meta({
        description: 'レスポンスの元になる投稿行。',
        example: {
          id: 'k9x2m4p7q1r8s3t6u0v5w2y8',
          text: 'はじめての投稿です！',
          img: null,
          authorId: 'tz4a98xxat96iws9zmbrgj3a',
          createdAt: new Date('2026-01-15T09:30:00.000Z'),
          updatedAt: new Date('2026-01-15T09:30:00.000Z'),
        },
      }),
    postParts: z
      .object({
        authors: z
          .array(
            z
              .object({
                id: z.string(),
                username: z.string(),
                fullName: z.string(),
                profileImg: z.string().nullable(),
              })
              .readonly(),
          )
          .readonly(),
        repostCounts: z
          .array(z.object({ postId: z.string(), count: z.number() }).readonly())
          .readonly(),
        repostedPostIds: z.array(z.object({ postId: z.string() }).readonly()).readonly(),
        likeCounts: z
          .array(z.object({ postId: z.string(), count: z.number() }).readonly())
          .readonly(),
        likedPostIds: z.array(z.object({ postId: z.string() }).readonly()).readonly(),
        commentCounts: z
          .array(z.object({ postId: z.string(), count: z.number() }).readonly())
          .readonly(),
        bookmarkedPostIds: z.array(z.object({ postId: z.string() }).readonly()).readonly(),
        mentions: z
          .array(
            z
              .object({
                postId: z.string(),
                id: z.string(),
                username: z.string(),
                fullName: z.string(),
                profileImg: z.string().nullable(),
              })
              .readonly(),
          )
          .readonly(),
      })
      .readonly()
      .meta({
        description:
          '投稿の組み立てに使う付随データ一式。投稿ごとではなく 1 回でまとめて取得する。',
        example: {
          authors: [
            {
              id: 'tz4a98xxat96iws9zmbrgj3a',
              username: 'alice',
              fullName: 'Alice',
              profileImg: null,
            },
          ],
          repostCounts: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8', count: 3 }],
          repostedPostIds: [],
          likeCounts: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8', count: 12 }],
          likedPostIds: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8' }],
          commentCounts: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8', count: 2 }],
          bookmarkedPostIds: [],
          mentions: [],
        },
      }),
  })
  .readonly()
  .meta({ description: '投稿を 1 件組み立てる入力' })

/**
 * 投稿の行 1 件と付随データから、レスポンス用の投稿を 1 件組み立てる。D1 には触れない純粋関数。
 *
 * 単体取得と、書き込み（投稿の作成・リポスト・いいね・ブックマークとその取り消し）のあとの組み直しで使う。中身は makePosts に 1 行だけ渡して先頭を返す
 * 薄いラッパー。投稿者を解決できないとき（読み込みの途中でアカウントが削除された場合など）は
 * undefined を返すので、呼び出し側の usecase が NotFoundError にする。
 *
 * @param input.post - 投稿の行 1 件（readPost の結果など）
 * @param input.postParts - この投稿だけについての付随データ（readPostParts の結果）
 * @returns レスポンス用の投稿。投稿者を解決できなければ undefined
 *
 * @example
 * ```ts
 * makePost({
 *   post: {
 *     id: 'k9x2m4p7q1r8s3t6u0v5w2y8',
 *     text: null,
 *     img: 'posts/k9x2m4p7q1r8s3t6u0v5w2y8',
 *     authorId: 'tz4a98xxat96iws9zmbrgj3a',
 *     createdAt: new Date('2026-01-15T09:30:00.000Z'),
 *     updatedAt: new Date('2026-01-15T09:30:00.000Z'),
 *   },
 *   postParts: {
 *     authors: [{ id: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice', fullName: 'Alice', profileImg: null }],
 *     repostCounts: [],
 *     repostedPostIds: [{ postId: 'k9x2m4p7q1r8s3t6u0v5w2y8' }],
 *     likeCounts: [],
 *     likedPostIds: [],
 *     commentCounts: [],
 *     bookmarkedPostIds: [],
 *     mentions: [],
 *   },
 * })
 * // => { id: 'k9x2m4p7q1r8s3t6u0v5w2y8', img: '/api/media/posts/k9x2m4p7q1r8s3t6u0v5w2y8',
 * //      author: { ... }, repostCount: 0, reposted: true, likeCount: 0, liked: false, commentCount: 0,
 * //      bookmarked: false, mentions: [], createdAt: Date(...), updatedAt: Date(...) }
 * //    （text が null なので text キーはない）
 * ```
 */
export function makePost(input: z.infer<typeof MakePostInput>) {
  return makePosts({
    posts: [{ ...input.post, repostedById: null }],
    postParts: input.postParts,
  }).at(0)
}

const IsPostAuthorInput = z
  .object({
    authorId: z
      .string()
      .meta({ description: '投稿者のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    userId: z.string().meta({
      description: '操作しようとしているユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: '投稿者本人かを判定する入力',
    example: { authorId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * userId が投稿を書いた本人かを判定する。D1 には触れない純粋関数。
 *
 * 投稿の削除など、本人だけに許す操作の判断に使う（本人でなければ usecase が ForbiddenError にする）。
 *
 * @param input.authorId - 投稿者のユーザー ID（readPostMeta で読んだ posts.authorId）
 * @param input.userId - 操作しようとしているユーザーの ID（ログイン中のユーザー）
 * @returns 本人なら true
 *
 * @example
 * ```ts
 * isPostAuthor({ authorId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'tz4a98xxat96iws9zmbrgj3a' }) // => true
 * isPostAuthor({ authorId: 'tz4a98xxat96iws9zmbrgj3a', userId: 'k9x2m4p7q1r8s3t6u0v5w2y8' }) // => false
 * ```
 */
export function isPostAuthor(input: z.infer<typeof IsPostAuthorInput>) {
  return input.authorId === input.userId
}

const ParseMentionsInput = z
  .object({
    text: z.string().meta({
      description: '投稿の本文。',
      example: '@alice @Bob こんにちは！',
    }),
  })
  .readonly()
  .meta({
    description: '本文からメンションを読み取る入力',
    example: { text: '@alice @Bob こんにちは！' },
  })

/**
 * 本文に書かれたメンション（`@ユーザー名`）を読み取り、小文字にしたユーザー名（users.usernameKey と同じ形）の
 * 一覧にする。D1 には触れない純粋関数。実在するユーザーかどうかは見ない（usecase が usernameKey で引く）。
 *
 * - `@` の直後の英数字とアンダースコア 1〜15 文字をユーザー名として読む。16 文字以上続くものはユーザー名ではないので読まない
 * - `@` の直前が英数字・アンダースコア・`@`・`/`・`.` のものは読まない（メールアドレスや URL の一部）
 * - 同じユーザーは 1 回だけ（大文字・小文字は区別しない）。本文に出てきた順
 * - 10 人を超える本文は、入口の検証（main.tsp の mentionLimitRefine。読み方はここと同じ）が 422 で弾くので届かない。
 *   それでも createMentions が D1 のパラメータ上限（100 個）を超えないよう、ここでも先頭の 10 人で切る
 *
 * @param input.text - 投稿の本文
 * @returns 小文字にしたユーザー名の配列（出てきた順、重複なし、10 件まで）。メンションがなければ空配列
 *
 * @example
 * ```ts
 * parseMentions({ text: '@alice @Bob こんにちは！ @ALICE' }) // => ['alice', 'bob']
 * parseMentions({ text: 'mail@example.com https://example.com/@alice' }) // => []
 * ```
 */
export function parseMentions(input: z.infer<typeof ParseMentionsInput>) {
  const matches = input.text.matchAll(/(?<![A-Za-z0-9_@/.])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/gu)
  return [...new Set(Array.from(matches, (match) => (match[1] ?? '').toLowerCase()))].slice(0, 10)
}
