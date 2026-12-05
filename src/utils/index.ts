/**
 * ポスト一覧の無限スクロール設定（カーソル方式）。
 *
 * ルートの loader（先読み）とコンポーネント（描画）で同じ設定を使うことで、
 * 両者が同じクエリキー・同じページ境界を共有し、初回描画がキャッシュヒットになる。
 * キーは `['posts', '/posts', 'infinite', args]`（例: `args` = `{ query: { feed: 'all' } }`）で、
 * ここで足す `cursor` はキーに入らない（ページは 1 つのキャッシュの `pages` に積まれる）。
 *
 * 次のページは、前のレスポンスの `nextCursor`（そのページの最後のポストの位置）から取る。
 * ページ番号で取る方式と違い、読んでいる間に新しいポストが増えても、同じポストが次のページに
 * もう一度出たり、飛ばされたりしない。`nextCursor` が null なら最終ページ。
 *
 * ```mermaid
 * flowchart LR
 *   P1["cursor なし<br/>20 件 + nextCursor=A"] -->|"cursor=A"| P2["20 件 + nextCursor=B"]
 *   P2 -->|"cursor=B"| P3["7 件 + nextCursor=null"]
 *   P3 --> End(["hasNextPage = false"])
 * ```
 *
 * @example
 * ```ts
 * // loader（先読み）
 * context.queryClient.infiniteQuery(
 *   getPostsInfiniteQueryOptions({ query: { feed: 'all' } }, postsPagination),
 * )
 * // コンポーネント（描画）
 * useSuspenseInfinitePosts({ query: { feed: 'all' } }, postsPagination)
 * ```
 */
export const postsPagination = {
  /** 最初のページはカーソルなし（先頭から） */
  initialPageParam: null,
  /** 次のページのカーソルを返す。null ならもう次はない */
  getNextPageParam(lastPage: { nextCursor: string | null }) {
    return lastPage.nextCursor
  },
  /** 元のリクエスト引数の `query` にカーソルを足して、そのページを取るための引数にする */
  getRequestArgs(
    args: {
      query: {
        feed?: 'all' | 'following' | 'bookmarks'
        author?: string
        cursor?: string
        rows?: unknown
      }
    },
    pageParam: unknown,
  ) {
    return typeof pageParam === 'string'
      ? { ...args, query: { ...args.query, cursor: pageParam } }
      : args
  },
} as const

/**
 * 通知一覧のページ送り設定（カーソル方式）。ルートの loader（先読み）とコンポーネント（描画）で
 * 同じ設定を使い、同じクエリキー（`['notifications', '/notifications', 'infinite', { query: {} }]`）を
 * 共有する。ここで足す `cursor` はキーに入らない（ページは 1 つのキャッシュの `pages` に積まれる）。
 *
 * 次のページは、前のレスポンスの `nextCursor`（そのページの最後の通知の位置）から取る。
 * `nextCursor` が null なら最終ページ。
 *
 * @example
 * ```ts
 * useSuspenseInfiniteNotifications({ query: {} }, notificationsPagination)
 * ```
 */
export const notificationsPagination = {
  /** 最初のページはカーソルなし（先頭から） */
  initialPageParam: null,
  /** 次のページのカーソルを返す。null ならもう次はない */
  getNextPageParam(lastPage: { nextCursor: string | null }) {
    return lastPage.nextCursor
  },
  /** 元のリクエスト引数の `query` にカーソルを足して、そのページを取るための引数にする */
  getRequestArgs(args: { query: { cursor?: string; rows?: unknown } }, pageParam: unknown) {
    return typeof pageParam === 'string'
      ? { ...args, query: { ...args.query, cursor: pageParam } }
      : args
  },
} as const

/**
 * フォロワー / フォロー中の一覧の無限スクロール設定（カーソル方式）。ルートの loader（先読み）と
 * コンポーネント（描画）で同じ設定を使い、同じクエリキー
 * （`['users', '/users/:username/followers', 'infinite', { param: { username }, query: {} }]`。
 * フォロー中は `'/users/:username/following'`）を共有する。ここで足す `cursor` はキーに入らない
 * （ページは 1 つのキャッシュの `pages` に積まれる）。
 *
 * 次のページは、前のレスポンスの `nextCursor`（そのページの最後のユーザーの位置）から取る。
 * `nextCursor` が null なら最終ページ。
 *
 * @example
 * ```ts
 * useSuspenseInfiniteUsersUsernameFollowers({ param: { username }, query: {} }, followsPagination)
 * ```
 */
export const followsPagination = {
  /** 最初のページはカーソルなし（先頭から） */
  initialPageParam: null,
  /** 次のページのカーソルを返す。null ならもう次はない */
  getNextPageParam(lastPage: { nextCursor: string | null }) {
    return lastPage.nextCursor
  },
  /** 元のリクエスト引数の `query` にカーソルを足して、そのページを取るための引数にする */
  getRequestArgs(
    args: { param: { username: string }; query: { cursor?: string; rows?: unknown } },
    pageParam: unknown,
  ) {
    return typeof pageParam === 'string'
      ? { ...args, query: { ...args.query, cursor: pageParam } }
      : args
  },
} as const

/**
 * ポストへのコメント一覧の無限スクロール設定（カーソル方式）。一覧のコンポーネントが使い、クエリキー
 * （`['posts', '/posts/:postId/comments', 'infinite', { param: { postId }, query: {} }]`）を共有する。
 * 先頭が `'posts'` なので、ポストの書き込み後の `['posts']` の無効化でコメント一覧も取り直される。
 * ここで足す `cursor` はキーに入らない（ページは 1 つのキャッシュの `pages` に積まれる）。
 *
 * 次のページは、前のレスポンスの `nextCursor`（そのページの最後のコメントの位置）から取る。
 * `nextCursor` が null なら最終ページ。
 *
 * @example
 * ```ts
 * useSuspenseInfinitePostsPostIdComments({ param: { postId }, query: {} }, commentsPagination)
 * ```
 */
export const commentsPagination = {
  /** 最初のページはカーソルなし（先頭から） */
  initialPageParam: null,
  /** 次のページのカーソルを返す。null ならもう次はない */
  getNextPageParam(lastPage: { nextCursor: string | null }) {
    return lastPage.nextCursor
  },
  /** 元のリクエスト引数の `query` にカーソルを足して、そのページを取るための引数にする */
  getRequestArgs(
    args: { param: { postId: string }; query: { cursor?: string; rows?: unknown } },
    pageParam: unknown,
  ) {
    return typeof pageParam === 'string'
      ? { ...args, query: { ...args.query, cursor: pageParam } }
      : args
  },
} as const
