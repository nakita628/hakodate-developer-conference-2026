import { useState, useTransition } from 'react'

import { CreatePost } from './CreatePost'
import { PostFeed } from './PostFeed'

/** 表示するフィード。`all`（おすすめ: 全員のポスト）/ `following`（フォロー中のユーザーのポスト） */
type Feed = 'all' | 'following'

/**
 * `/` のホーム画面。「おすすめ / フォロー中」のタブ、ポスト作成フォーム（{@link CreatePost}）、
 * 選んだフィードのポスト一覧（{@link PostFeed}）を表示する。
 *
 * タブの切り替えは `useTransition` で行うので、新しいフィードを読み込む間も今の一覧を表示したままに
 * する（スケルトンでちらつかない）。一度開いたフィードはキャッシュがあるので即座に切り替わる。
 */
export function Timeline() {
  const [feed, setFeed] = useState<Feed>('all')
  const [isPending, startTransition] = useTransition()
  const tabs = [
    { value: 'all', label: 'おすすめ' },
    { value: 'following', label: 'フォロー中' },
  ] as const

  return (
    <div className="mr-auto min-h-screen min-w-0 flex-[4_4_0] border-r border-gray-700">
      <div className="flex w-full border-b border-gray-700">
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            aria-pressed={feed === tab.value}
            onClick={() => {
              startTransition(() => {
                setFeed(tab.value)
              })
            }}
            className="relative flex flex-1 cursor-pointer justify-center p-3 transition duration-300 hover:bg-stone-900"
          >
            {tab.label}
            {feed === tab.value && (
              <div className="absolute bottom-0 h-1 w-10 rounded-full bg-sky-500" />
            )}
          </button>
        ))}
      </div>
      <CreatePost />
      <div aria-busy={isPending} className={isPending ? 'opacity-60 transition-opacity' : ''}>
        <PostFeed query={{ feed }} />
      </div>
    </div>
  )
}
