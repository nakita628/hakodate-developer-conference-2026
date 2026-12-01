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
        },
      }),
  })
  .readonly()
  .meta({
    description: '投稿一覧を組み立てる入力',
    example: { posts: [], postParts: { authors: [], repostCounts: [], repostedPostIds: [] } },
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
 * - repostedBy はリポスト経由で並んだ行（repostedById がある行）にだけ付く
 *
 * @param input.posts - 投稿の行（readPosts / readPostsByAuthor / readFollowingPosts などの結果）
 * @param input.postParts - authors（投稿者とリポストした人）/ repostCounts（投稿ごとのリポスト数）/
 *   repostedPostIds（閲覧者がリポスト済みの投稿 ID）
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
 *   },
 * })
 * // => [{
 * //   id: 'k9x2m4p7q1r8s3t6u0v5w2y8',
 * //   text: 'はじめての投稿です！',
 * //   author: { id: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice', fullName: 'Alice', profileImg: null },
 * //   repostCount: 3,
 * //   reposted: false,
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
        ...(repostedBy !== undefined ? { repostedBy: UserDomain.makeUserSummary(repostedBy) } : {}),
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
        },
      }),
  })
  .readonly()
  .meta({ description: '投稿を 1 件組み立てる入力' })

/**
 * 投稿の行 1 件と付随データから、レスポンス用の投稿を 1 件組み立てる。D1 には触れない純粋関数。
 *
 * 単体取得と、書き込み（投稿の作成・リポスト・リポスト取り消し）のあとの組み直しで使う。中身は makePosts に 1 行だけ渡して先頭を返す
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
 *   },
 * })
 * // => { id: 'k9x2m4p7q1r8s3t6u0v5w2y8', img: '/api/media/posts/k9x2m4p7q1r8s3t6u0v5w2y8',
 * //      author: { ... }, repostCount: 0, reposted: true, createdAt: Date(...), updatedAt: Date(...) }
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
