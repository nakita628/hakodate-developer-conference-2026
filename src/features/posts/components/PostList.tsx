import { useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'

import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { getPostsInfiniteQueryKey, getPostsQueryKey, useSuspenseInfinitePosts } from '@/hooks'
import { client } from '@/lib'

import { Post } from './Post'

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
        feed?: 'all' | 'following'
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
 * ポスト一覧を表示し、末尾までスクロールすると次のページを読み込む（無限スクロール）。
 *
 * `useSuspenseInfinitePosts({ query }, postsPagination)` で取得するので、読み込み中・失敗は親の
 * `PostFeed`（`Suspense` / `ErrorBoundary`）が扱う。ここに来るのは取得に成功したときだけ。
 * キーは `['posts', '/posts', 'infinite', { query }]` で、ルートの loader が同じキー・同じ
 * {@link postsPagination} で先読みしているので、初回はキャッシュから描画する。`fetchNextPage()` で
 * 取ったページは同じキーのキャッシュ（`data.pages`）に追加される。投稿・削除・リポストのあとは
 * `['posts']` の無効化で、このキーも取り直される。
 * 0 件なら「まだポストがありません」を表示する。
 *
 * ページはカーソル方式で取るので、読み込みの合間に新しいポストが増えても、同じポストが
 * 2 つのページに出ることはない。ただし、リポストを含むタイムラインでは、ポストの並び順を
 * 「最新のリポストの時刻」で決めている。スクロールの途中でリポストが取り消されると、その
 * ポストの位置が下がり、あとのページにもう一度出ることがある。そのため、ページをつなげるときに
 * `id` で重複を除き、最初に出てきたものを残す（`key={post.id}` が重複しないようにするため）。
 *
 * 末尾に置いた番兵要素を `IntersectionObserver` で監視し、画面に入ったら `fetchNextPage()` を呼ぶ。
 * 次のページがない（`nextCursor` が null）ときは番兵を置かない。
 *
 * **新しいポストの自動反映**: 5 秒ごとに先頭の 1 件だけ（`rows: 1`）を取り、一覧の先頭と違えば一覧を
 * 取り直す（無効化する）。毎回すべてのページを取り直すより軽く、新しいポストは数秒で先頭に入る。
 * タブが裏にあるあいだは確かめない（`refetchIntervalInBackground` の既定が false）。
 * 取り直しの間もキャッシュのデータを表示し続けるので、スケルトンにはならない。
 *
 * ```mermaid
 * sequenceDiagram
 *   actor User as ユーザー
 *   participant PL as PostList
 *   participant IO as IntersectionObserver
 *   participant API as GET /api/posts?cursor=
 *   User->>PL: 一覧の末尾までスクロール
 *   IO->>PL: 番兵が画面に入った
 *   PL->>API: fetchNextPage()（読み込み中は番兵にスピナー）
 *   API-->>PL: 次のページ（items と nextCursor）
 *   Note over PL: nextCursor が null なら hasNextPage = false で番兵を消す
 * ```
 *
 * @param query - 取得条件（`{ feed: 'all' | 'following' }` または `{ author: ユーザー名 }`）
 */
export function PostList({ query }: Parameters<typeof useSuspenseInfinitePosts>[0]) {
  const {
    data,
    dataUpdatedAt,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfinitePosts({ query }, postsPagination)
  const queryClient = useQueryClient()
  const headArgs = { query: { ...query, rows: '1' } }
  useQuery({
    queryKey: getPostsQueryKey(headArgs),
    // 先頭の 1 件を取り、一覧の先頭と違えば新しいポストがあるので、一覧を取り直す
    async queryFn({ signal }) {
      const head = await parseResponse(client.posts.$get(headArgs, { init: { signal } }))
      const listKey = getPostsInfiniteQueryKey({ query })
      const list = queryClient.getQueryData<typeof data>(listKey)
      if (list !== undefined && head.items[0]?.id !== list.pages[0]?.items[0]?.id) {
        void queryClient.invalidateQueries({ queryKey: listKey, exact: true })
      }
      return head
    },
    refetchInterval: 5000,
  })
  const seenIds = new Set<string>()
  const posts = data.pages
    .flatMap((page) => page.items)
    .filter((post) => {
      if (seenIds.has(post.id)) return false
      seenIds.add(post.id)
      return true
    })
  const now = new Date(dataUpdatedAt)
  if (posts.length === 0) {
    return <p className="my-4 text-center">まだポストがありません 👻</p>
  }

  return (
    <div>
      {posts.map((post) => (
        <Post key={post.id} post={post} now={now} />
      ))}
      {hasNextPage && isFetchNextPageError && (
        // 次のページの取得に失敗したら、自動では読み直さない（番兵が画面に入ったままだと、失敗と再取得を
        // 繰り返してしまうため）。失敗したことを伝え、読み直すかはユーザーに任せる。
        <div className="flex flex-col items-center gap-2 p-4" role="alert">
          <p className="text-sm text-gray-500">ポストを読み込めませんでした</p>
          <Button variant="outline" size="sm" onClick={() => void fetchNextPage()}>
            もう一度読み込む
          </Button>
        </div>
      )}
      {hasNextPage && !isFetchNextPageError && (
        <div
          ref={(el) => {
            if (el === null) return
            const observer = new IntersectionObserver((entries) => {
              // cancelRefetch: false にして、投稿のあとなどに全ページを取り直している最中なら、それを止めずに待つ
              if (entries[0]?.isIntersecting === true && !isFetchingNextPage) {
                void fetchNextPage({ cancelRefetch: false })
              }
            })
            observer.observe(el)
            return () => {
              observer.disconnect()
            }
          }}
          className="flex justify-center p-4"
        >
          {isFetchingNextPage && <Spinner size="sm" />}
        </div>
      )}
    </div>
  )
}
