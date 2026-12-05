import { PostFeed } from './PostFeed'

/**
 * `/bookmarks` のブックマーク画面。自分がブックマークしたポストを、ブックマークした新しい順に表示する
 * （{@link PostFeed} に `{ feed: 'bookmarks' }` を渡す）。
 *
 * ブックマークは本人にしか見えない。ポストのブックマークボタンで外すと、`['posts']` の無効化でこの一覧も
 * 取り直され、そのポストは一覧から消える。
 */
export function Bookmarks() {
  return (
    <div className="mr-auto min-h-screen min-w-0 flex-[4_4_0] border-r border-gray-700">
      <div className="border-b border-gray-700 p-4">
        <h1 className="font-bold">ブックマーク</h1>
      </div>
      <PostFeed query={{ feed: 'bookmarks' }} />
    </div>
  )
}
