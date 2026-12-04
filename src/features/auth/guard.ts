import type { QueryClient } from '@tanstack/react-query'
import { DetailedError } from 'hono/client'

import { getAuthMeQueryOptions } from '@/hooks'

/**
 * 認証ゲートの中核。ログイン中のユーザーを返し、未ログインなら `null` を返す。
 *
 * `_authenticated` レイアウトの `beforeLoad` から描画前に呼ばれ、`null` のときは呼び出し側が
 * `/login` へリダイレクトする（ルーティングは `routes/_authenticated.tsx` にある）。
 * 逆に `/login`・`/signup` の `beforeLoad` は、ユーザーが返ってきたら `/` へリダイレクトする。
 *
 * ```mermaid
 * flowchart TD
 *   Call["fetchAuthUser(queryClient)"] --> Q["queryClient.query(getAuthMeQueryOptions)<br/>staleTime: 0 / retry: false"]
 *   Q -->|GET /api/auth/me 200| Cache[("getAuthMeQueryKey に保存")] --> User["ユーザーを返す"]
 *   Q -->|401 / 404| Clear["queryClient.clear()"] --> Null["null を返す"]
 *   Q -->|5xx / 通信失敗| Throw["throw（ルートのエラー表示）"]
 *   User --> A1["_authenticated: そのまま描画"]
 *   User --> L1["/login, /signup: redirect → /"]
 *   Null --> A2["_authenticated: redirect → /login"]
 *   Null --> L2["/login, /signup: フォームを描画"]
 * ```
 *
 * 設計上のポイントは 3 つ:
 * - **`staleTime: 0` の `queryClient.query`** を使い（プリロードを除く。下を参照）、`staleTime: 'static'` でキャッシュを返すだけの呼び方はしない。キャッシュ済みの
 *   ユーザーをサーバーに確認せず返してしまうと、期限切れ・別タブでのログアウト・サーバー側での失効が
 *   あっても保護された画面が一度開いてしまう。描画を止めるゲートは最新の答えを待ってこそ意味がある。
 * - **`retry: false`** — 401（未ログイン）は想定内の応答であり、一時的な失敗ではない。
 *   リトライしても往復が増えてゲートが遅れるだけ。
 * - **401 / 404 だけ `clear + null`** — 401（未ログイン）・404（ユーザーが削除済み）は「未ログイン」として
 *   扱う。その際にキャッシュを空にし、同じタブで次にログインした人が前のユーザーのポスト・通知・
 *   プロフィールを読めないようにする。5xx や通信の失敗はログインの状態と関係がないので throw し、
 *   ログイン画面に移したりキャッシュを消したりしない。
 *
 * 成功時の結果は `getAuthMeQueryKey()`（`['auth', '/auth/me']`）のキャッシュに入るので、以降の
 * `useSuspenseAuthMe()`（Sidebar や Post など。同じキーを読む）は待たずに使い回せる。つまりこのゲートは認証チェックと
 * `me` の先読みを兼ねている。
 *
 * プリロード（リンクにホバーしたとき）だけは例外で、キャッシュに `me` があればそれを使う。ホバーのたびに
 * `GET /api/auth/me` を送らないためで、実際に画面を移るときの `beforeLoad` は改めてサーバーに確認する。
 *
 * @param queryClient - ルーター context の `queryClient`（アプリ全体で共有しているもの）
 * @param options.preload - `beforeLoad` の `preload`。true ならキャッシュがあればそれを返す
 * @returns ログイン中のユーザー（`GET /api/auth/me` の応答）。未ログインなら `null`
 * @throws 5xx・通信の失敗のとき（`hono/client` の `DetailedError` か `TypeError`）
 *
 * @example
 * ```ts
 * beforeLoad: async ({ context }) => {
 *   if ((await fetchAuthUser(context.queryClient)) === null) throw redirect({ to: '/login' })
 * }
 * ```
 */
export async function fetchAuthUser(queryClient: QueryClient, options?: { preload?: boolean }) {
  try {
    return await queryClient.query({
      ...getAuthMeQueryOptions(),
      retry: false,
      staleTime: options?.preload === true ? 'static' : 0,
    })
  } catch (error) {
    if (
      !(error instanceof DetailedError && (error.statusCode === 401 || error.statusCode === 404))
    ) {
      throw error
    }
    queryClient.clear()
    return null
  }
}
