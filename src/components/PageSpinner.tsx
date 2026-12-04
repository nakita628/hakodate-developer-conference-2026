import { Spinner } from '@/components/ui/Spinner'

/**
 * 画面の読み込み中に、中央カラムいっぱいにスピナーを出す。
 * ルートの `pendingComponent` に渡し、loader が `pendingMs` を過ぎても終わらないときに出す。
 * 3 カラムのレイアウトの中央のカラムに収まる。
 */
export function PageSpinner() {
  return (
    <div className="flex min-h-screen min-w-0 flex-[4_4_0] items-center justify-center border-r border-gray-700">
      <Spinner size="lg" />
    </div>
  )
}
