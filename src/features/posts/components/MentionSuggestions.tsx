import type { InferResponseType } from 'hono/client'

import { Avatar } from '@/components/ui/Avatar'
import type { client } from '@/lib'

/** `GET /api/users?q=` が返すユーザー 1 人の型（メンションの候補） */
type MentionCandidate = InferResponseType<typeof client.users.$get, 200>[number]

// サーバーの parseMentions（src/api/domain/post.ts）と同じ読み方。`@` の直前が英数字・アンダースコア・`@`・`/`・`.` の
// もの（メールアドレスや URL の一部）と、16 文字以上続くものは、メンションとして扱わない。
export const MENTION_RE = /(?<![A-Za-z0-9_@/.])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/gu

/**
 * メンションの候補の一覧（投稿フォームの入力欄のすぐ下に出す）。
 *
 * - 表示するだけで、データの取得（`useUsers`）とキー操作（↑ ↓ Enter Tab Escape）は親の CreatePost が持つ。
 *   フォーカスは入力欄に置いたままにするので、選んでいる候補は `aria-activedescendant`（各候補の `id`）で伝える
 * - 候補を押したときに入力欄からフォーカスが外れないよう、`onMouseDown` の既定の動作を止める。
 *   候補はボタンだが、キーボードでは入力欄から選ぶので Tab の移動先にはしない（`tabIndex={-1}`）
 */
export function MentionSuggestions({
  id,
  users,
  activeIndex,
  onSelect,
}: {
  /** 一覧（listbox）の id。入力欄の `aria-controls` と、各候補の id（`${id}-${index}`）に使う */
  id: string
  /** 候補のユーザー（`GET /api/users?q=` の結果） */
  users: readonly MentionCandidate[]
  /** キー操作で選んでいる候補の位置 */
  activeIndex: number
  /** 候補を選んだとき（クリック）に、そのユーザー名で呼ばれる */
  onSelect: (username: string) => void
}) {
  return (
    <div
      id={id}
      role="listbox"
      aria-label="メンションの候補"
      className="absolute top-full left-0 z-20 mt-1 max-h-72 w-72 overflow-y-auto rounded-lg border border-gray-700 bg-black shadow-lg"
    >
      {users.map((user, index) => (
        <button
          key={user.id}
          type="button"
          tabIndex={-1}
          id={`${id}-${index}`}
          role="option"
          aria-selected={index === activeIndex}
          className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left ${
            index === activeIndex ? 'bg-gray-800' : 'hover:bg-gray-900'
          }`}
          onMouseDown={(event) => {
            event.preventDefault()
          }}
          onClick={() => {
            onSelect(user.username)
          }}
        >
          <Avatar src={user.profileImg} className="h-8 w-8 shrink-0" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-bold">{user.fullName}</span>
            <span className="truncate text-sm text-gray-500">@{user.username}</span>
          </span>
        </button>
      ))}
    </div>
  )
}
