import type { RouteHandler } from '@hono/zod-openapi'
import { Effect, Match } from 'effect'

import type { Env } from '@/api/lib'
import type {
  deletePostsPostIdBookmarkRoute,
  deletePostsPostIdCommentsCommentIdRoute,
  deletePostsPostIdLikeRoute,
  deletePostsPostIdRepostRoute,
  deletePostsPostIdRoute,
  getPostsPostIdCommentsRoute,
  getPostsPostIdRoute,
  getPostsRoute,
  postPostsPostIdCommentsRoute,
  postPostsRoute,
  putPostsPostIdBookmarkRoute,
  putPostsPostIdLikeRoute,
  putPostsPostIdRepostRoute,
} from '@/api/routes'
import { CommentPageSchema, CommentSchema, PostPageSchema, PostSchema } from '@/api/routes'
import * as CommentUseCase from '@/api/usecases'
import * as PostUseCase from '@/api/usecases'

/**
 * `GET /posts` ハンドラ。フィード（全体 / フォロー中 / 特定ユーザー）の投稿を 1 ページ分、次のページのカーソルを付けて返す。
 *
 * エラーの対応: DatabaseError → 503。存在しないユーザーで絞り込んだときは空のページで 200 になる。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /posts?cursor=&rows=&feed=&author=
 *   H->>U: readPosts（author → authorUsername, viewerId = c.var.user.id）
 *   alt 成功
 *     U-->>H: { items, nextCursor }
 *     H-->>C: 200 PostPage
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は PostPageSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getPostsRouteHandler: RouteHandler<typeof getPostsRoute, Env> = (c) => {
  const data = c.req.valid('query')
  return Effect.runPromise(
    Effect.matchEffect(
      PostUseCase.readPosts({
        cursor: data.cursor,
        rows: data.rows,
        viewerId: c.var.user.id,
        feed: data.feed,
        authorUsername: data.author,
      }),
      {
        onSuccess: (value) => Effect.succeed(c.json(PostPageSchema.parse(value), 200)),
        onFailure: (error) =>
          Match.value(error).pipe(
            Match.tag('DatabaseError', (error) =>
              Effect.logError('database error', error.cause).pipe(
                Effect.as(
                  c.json(
                    {
                      type: '/problems/service-unavailable',
                      title: 'Service Unavailable',
                      status: 503,
                      detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                      instance: c.req.path,
                    } as const,
                    503,
                    { 'Content-Type': 'application/problem+json' },
                  ),
                ),
              ),
            ),
            Match.exhaustive,
          ),
      },
    ),
  )
}

/**
 * `GET /posts/{postId}` ハンドラ。投稿を 1 件返す。
 *
 * エラーの対応: NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /posts/{postId}
 *   H->>U: readPost（viewerId = c.var.user.id）
 *   alt 投稿が見つかった
 *     U-->>H: Post
 *     H-->>C: 200 Post
 *   else 投稿が存在しない（読み込みの途中で投稿者が削除された場合も）
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は PostSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getPostsPostIdRouteHandler: RouteHandler<typeof getPostsPostIdRoute, Env> = (c) => {
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(PostUseCase.readPost({ postId: data.postId, viewerId: c.var.user.id }), {
      onSuccess: (value) => Effect.succeed(c.json(PostSchema.parse(value), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `POST /posts` ハンドラ。投稿（multipart/form-data の本文と画像）を作成し、201 で返す。
 *
 * エラーの対応: BadRequestError → 400 / ForeignKeyConstraintError → 404 / NotFoundError → 404 / StorageError → 503 / DatabaseError → 503。
 * ForeignKeyConstraintError は、投稿者のアカウントが削除済みのとき（JWT がまだ有効な別の端末から投稿した場合など）。
 * エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /posts（form: text / img）
 *   H->>U: createPost（authorId = c.var.user.id）
 *   alt 作成に成功
 *     U-->>H: Post
 *     H-->>C: 201 Created Post
 *   else 本文も画像もない
 *     U-->>H: BadRequestError
 *     H-->>C: 400 Bad Request
 *   else 投稿者のアカウントが削除済み（外部キー違反）
 *     U-->>H: ForeignKeyConstraintError
 *     H-->>C: 404 Not Found（ユーザーが見つかりません）
 *   else 作成の直後に投稿者のアカウントが削除された
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else R2 の障害（画像の保存に失敗）
 *     U-->>H: StorageError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は PostSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const postPostsRouteHandler: RouteHandler<typeof postPostsRoute, Env> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('form')
  return Effect.runPromise(
    Effect.matchEffect(PostUseCase.createPost({ authorId: viewerId, ...data }), {
      onSuccess: (value) => Effect.succeed(c.json(PostSchema.parse(value), 201)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('BadRequestError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/bad-request',
                  title: 'Bad Request',
                  status: 400,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                400,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('ForeignKeyConstraintError', () =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: 'ユーザーが見つかりません',
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('StorageError', (error) =>
            Effect.logError('storage error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `DELETE /posts/{postId}` ハンドラ。自分の投稿を削除し、204 を返す。
 *
 * エラーの対応: ForbiddenError → 403 / NotFoundError → 404 / DatabaseError → 503。
 * 画像の削除は usecase がベストエフォートで行うので、StorageError は返らない。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: DELETE /posts/{postId}
 *   H->>U: deletePost（userId = c.var.user.id）
 *   alt 削除に成功
 *     U-->>H: void
 *     H-->>C: 204 No Content
 *   else 投稿が存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else 投稿者本人ではない
 *     U-->>H: ForbiddenError
 *     H-->>C: 403 Forbidden
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 * ```
 */
export const deletePostsPostIdRouteHandler: RouteHandler<typeof deletePostsPostIdRoute, Env> = (
  c,
) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(PostUseCase.deletePost({ postId: data.postId, userId: viewerId }), {
      onSuccess: () => Effect.succeed(c.body(null, 204)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('ForbiddenError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/forbidden',
                  title: 'Forbidden',
                  status: 403,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                403,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `PUT /posts/{postId}/repost` ハンドラ。投稿をリポストし、リポスト後の投稿を返す（冪等）。
 *
 * エラーの対応: NotFoundError → 404 / ForeignKeyConstraintError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: PUT /posts/{postId}/repost
 *   H->>U: createRepost（userId = c.var.user.id）
 *   alt 成功（リポスト済みでも同じ）
 *     U-->>H: Post
 *     H-->>C: 200 Post
 *   else 投稿が存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else 書き込みの直前に投稿か自分のアカウントが削除された（外部キー違反）
 *     U-->>H: ForeignKeyConstraintError
 *     H-->>C: 404 Not Found（投稿が見つかりません）
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は PostSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const putPostsPostIdRepostRouteHandler: RouteHandler<
  typeof putPostsPostIdRepostRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(PostUseCase.createRepost({ postId: data.postId, userId: viewerId }), {
      onSuccess: (value) => Effect.succeed(c.json(PostSchema.parse(value), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('ForeignKeyConstraintError', () =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: '投稿が見つかりません',
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `DELETE /posts/{postId}/repost` ハンドラ。リポストを取り消し、取り消し後の投稿を返す（冪等）。
 *
 * エラーの対応: NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: DELETE /posts/{postId}/repost
 *   H->>U: deleteRepost（userId = c.var.user.id）
 *   alt 成功（リポストしていなくても同じ）
 *     U-->>H: Post
 *     H-->>C: 200 Post
 *   else 投稿が存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は PostSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const deletePostsPostIdRepostRouteHandler: RouteHandler<
  typeof deletePostsPostIdRepostRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(PostUseCase.deleteRepost({ postId: data.postId, userId: viewerId }), {
      onSuccess: (value) => Effect.succeed(c.json(PostSchema.parse(value), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `PUT /posts/{postId}/like` ハンドラ。投稿にいいねし、いいね後の投稿を返す（冪等）。
 *
 * エラーの対応: NotFoundError → 404 / ForeignKeyConstraintError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: PUT /posts/{postId}/like
 *   H->>U: createLike（userId = c.var.user.id）
 *   alt 成功（いいね済みでも同じ）
 *     U-->>H: Post
 *     H-->>C: 200 Post
 *   else 投稿が存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else 書き込みの直前に投稿か自分のアカウントが削除された（外部キー違反）
 *     U-->>H: ForeignKeyConstraintError
 *     H-->>C: 404 Not Found（投稿が見つかりません）
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は PostSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const putPostsPostIdLikeRouteHandler: RouteHandler<typeof putPostsPostIdLikeRoute, Env> = (
  c,
) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(PostUseCase.createLike({ postId: data.postId, userId: viewerId }), {
      onSuccess: (value) => Effect.succeed(c.json(PostSchema.parse(value), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('ForeignKeyConstraintError', () =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: '投稿が見つかりません',
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `DELETE /posts/{postId}/like` ハンドラ。いいねを取り消し、取り消し後の投稿を返す（冪等）。
 *
 * エラーの対応: NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: DELETE /posts/{postId}/like
 *   H->>U: deleteLike（userId = c.var.user.id）
 *   alt 成功（いいねしていなくても同じ）
 *     U-->>H: Post
 *     H-->>C: 200 Post
 *   else 投稿が存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は PostSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const deletePostsPostIdLikeRouteHandler: RouteHandler<
  typeof deletePostsPostIdLikeRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(PostUseCase.deleteLike({ postId: data.postId, userId: viewerId }), {
      onSuccess: (value) => Effect.succeed(c.json(PostSchema.parse(value), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `PUT /posts/{postId}/bookmark` ハンドラ。投稿をブックマークし、ブックマーク後の投稿を返す（冪等）。
 *
 * エラーの対応: NotFoundError → 404 / ForeignKeyConstraintError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: PUT /posts/{postId}/bookmark
 *   H->>U: createBookmark（userId = c.var.user.id）
 *   alt 成功（ブックマーク済みでも同じ）
 *     U-->>H: Post
 *     H-->>C: 200 Post
 *   else 投稿が存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else 書き込みの直前に投稿か自分のアカウントが削除された（外部キー違反）
 *     U-->>H: ForeignKeyConstraintError
 *     H-->>C: 404 Not Found（投稿が見つかりません）
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は PostSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const putPostsPostIdBookmarkRouteHandler: RouteHandler<
  typeof putPostsPostIdBookmarkRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(PostUseCase.createBookmark({ postId: data.postId, userId: viewerId }), {
      onSuccess: (value) => Effect.succeed(c.json(PostSchema.parse(value), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('ForeignKeyConstraintError', () =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: '投稿が見つかりません',
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `DELETE /posts/{postId}/bookmark` ハンドラ。ブックマークを外し、外したあとの投稿を返す（冪等）。
 *
 * エラーの対応: NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: DELETE /posts/{postId}/bookmark
 *   H->>U: deleteBookmark（userId = c.var.user.id）
 *   alt 成功（ブックマークしていなくても同じ）
 *     U-->>H: Post
 *     H-->>C: 200 Post
 *   else 投稿が存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は PostSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const deletePostsPostIdBookmarkRouteHandler: RouteHandler<
  typeof deletePostsPostIdBookmarkRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(PostUseCase.deleteBookmark({ postId: data.postId, userId: viewerId }), {
      onSuccess: (value) => Effect.succeed(c.json(PostSchema.parse(value), 200)),
      onFailure: (error) =>
        Match.value(error).pipe(
          Match.tag('NotFoundError', (error) =>
            Effect.succeed(
              c.json(
                {
                  type: '/problems/not-found',
                  title: 'Not Found',
                  status: 404,
                  detail: error.message,
                  instance: c.req.path,
                } as const,
                404,
                { 'Content-Type': 'application/problem+json' },
              ),
            ),
          ),
          Match.tag('DatabaseError', (error) =>
            Effect.logError('database error', error.cause).pipe(
              Effect.as(
                c.json(
                  {
                    type: '/problems/service-unavailable',
                    title: 'Service Unavailable',
                    status: 503,
                    detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                    instance: c.req.path,
                  } as const,
                  503,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
          ),
          Match.exhaustive,
        ),
    }),
  )
}

/**
 * `GET /posts/{postId}/comments` ハンドラ。投稿へのコメントを 1 ページ分、次のページのカーソルを付けて返す。
 *
 * エラーの対応: NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: GET /posts/{postId}/comments?cursor=&rows=
 *   H->>U: readComments
 *   alt 成功
 *     U-->>H: { items, nextCursor }
 *     H-->>C: 200 CommentPage
 *   else 投稿が存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は CommentPageSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const getPostsPostIdCommentsRouteHandler: RouteHandler<
  typeof getPostsPostIdCommentsRoute,
  Env
> = (c) => {
  const data = { ...c.req.valid('param'), ...c.req.valid('query') }
  return Effect.runPromise(
    Effect.matchEffect(
      CommentUseCase.readComments({ postId: data.postId, cursor: data.cursor, rows: data.rows }),
      {
        onSuccess: (value) => Effect.succeed(c.json(CommentPageSchema.parse(value), 200)),
        onFailure: (error) =>
          Match.value(error).pipe(
            Match.tag('NotFoundError', (error) =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/not-found',
                    title: 'Not Found',
                    status: 404,
                    detail: error.message,
                    instance: c.req.path,
                  } as const,
                  404,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('DatabaseError', (error) =>
              Effect.logError('database error', error.cause).pipe(
                Effect.as(
                  c.json(
                    {
                      type: '/problems/service-unavailable',
                      title: 'Service Unavailable',
                      status: 503,
                      detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                      instance: c.req.path,
                    } as const,
                    503,
                    { 'Content-Type': 'application/problem+json' },
                  ),
                ),
              ),
            ),
            Match.exhaustive,
          ),
      },
    ),
  )
}

/**
 * `POST /posts/{postId}/comments` ハンドラ。投稿にコメントし、作成したコメントを 201 で返す。
 *
 * エラーの対応: NotFoundError → 404 / ForeignKeyConstraintError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: POST /posts/{postId}/comments { text }
 *   H->>U: createComment（authorId = c.var.user.id）
 *   alt 成功
 *     U-->>H: Comment
 *     H-->>C: 201 Comment
 *   else 投稿が存在しない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else 書き込みの直前に投稿か自分のアカウントが削除された（外部キー違反）
 *     U-->>H: ForeignKeyConstraintError
 *     H-->>C: 404 Not Found（投稿が見つかりません）
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 *   Note over H: 成功時は CommentSchema.parse でレスポンスを検証する。<br/>契約とずれていれば例外になり、app.onError が 500 を返す
 * ```
 */
export const postPostsPostIdCommentsRouteHandler: RouteHandler<
  typeof postPostsPostIdCommentsRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  const data = { ...c.req.valid('param'), ...c.req.valid('json') }
  return Effect.runPromise(
    Effect.matchEffect(
      CommentUseCase.createComment({ postId: data.postId, authorId: viewerId, text: data.text }),
      {
        onSuccess: (value) => Effect.succeed(c.json(CommentSchema.parse(value), 201)),
        onFailure: (error) =>
          Match.value(error).pipe(
            Match.tag('NotFoundError', (error) =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/not-found',
                    title: 'Not Found',
                    status: 404,
                    detail: error.message,
                    instance: c.req.path,
                  } as const,
                  404,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('ForeignKeyConstraintError', () =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/not-found',
                    title: 'Not Found',
                    status: 404,
                    detail: '投稿が見つかりません',
                    instance: c.req.path,
                  } as const,
                  404,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('DatabaseError', (error) =>
              Effect.logError('database error', error.cause).pipe(
                Effect.as(
                  c.json(
                    {
                      type: '/problems/service-unavailable',
                      title: 'Service Unavailable',
                      status: 503,
                      detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                      instance: c.req.path,
                    } as const,
                    503,
                    { 'Content-Type': 'application/problem+json' },
                  ),
                ),
              ),
            ),
            Match.exhaustive,
          ),
      },
    ),
  )
}

/**
 * `DELETE /posts/{postId}/comments/{commentId}` ハンドラ。自分のコメントを削除し、204 を返す。
 *
 * エラーの対応: ForbiddenError → 403 / NotFoundError → 404 / DatabaseError → 503。エラーは RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant C as Client
 *   participant H as Handler
 *   participant U as UseCase
 *   C->>H: DELETE /posts/{postId}/comments/{commentId}
 *   H->>U: deleteComment（userId = c.var.user.id）
 *   alt 削除に成功
 *     U-->>H: void
 *     H-->>C: 204 No Content
 *   else コメントを書いた本人ではない
 *     U-->>H: ForbiddenError
 *     H-->>C: 403 Forbidden
 *   else コメントが存在しない・その投稿へのコメントでない
 *     U-->>H: NotFoundError
 *     H-->>C: 404 Not Found
 *   else D1 の障害
 *     U-->>H: DatabaseError
 *     Note over H: cause をログに出す
 *     H-->>C: 503 Service Unavailable
 *   end
 * ```
 */
export const deletePostsPostIdCommentsCommentIdRouteHandler: RouteHandler<
  typeof deletePostsPostIdCommentsCommentIdRoute,
  Env
> = (c) => {
  const viewerId = c.var.user.id
  const data = c.req.valid('param')
  return Effect.runPromise(
    Effect.matchEffect(
      CommentUseCase.deleteComment({
        postId: data.postId,
        commentId: data.commentId,
        userId: viewerId,
      }),
      {
        onSuccess: () => Effect.succeed(c.body(null, 204)),
        onFailure: (error) =>
          Match.value(error).pipe(
            Match.tag('ForbiddenError', (error) =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/forbidden',
                    title: 'Forbidden',
                    status: 403,
                    detail: error.message,
                    instance: c.req.path,
                  } as const,
                  403,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('NotFoundError', (error) =>
              Effect.succeed(
                c.json(
                  {
                    type: '/problems/not-found',
                    title: 'Not Found',
                    status: 404,
                    detail: error.message,
                    instance: c.req.path,
                  } as const,
                  404,
                  { 'Content-Type': 'application/problem+json' },
                ),
              ),
            ),
            Match.tag('DatabaseError', (error) =>
              Effect.logError('database error', error.cause).pipe(
                Effect.as(
                  c.json(
                    {
                      type: '/problems/service-unavailable',
                      title: 'Service Unavailable',
                      status: 503,
                      detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
                      instance: c.req.path,
                    } as const,
                    503,
                    { 'Content-Type': 'application/problem+json' },
                  ),
                ),
              ),
            ),
            Match.exhaustive,
          ),
      },
    ),
  )
}
