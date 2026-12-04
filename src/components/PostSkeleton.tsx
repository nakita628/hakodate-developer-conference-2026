import { Skeleton } from '@/components/ui/Skeleton'

/**
 * ポスト 1 件分の読み込み中プレースホルダー（アイコン・名前・本文・画像の形の灰色の箱）。
 * `PostFeed` の `Suspense` フォールバックで 3 つ並べて使う。
 */
export function PostSkeleton() {
  return (
    <div className="flex w-full animate-pulse gap-4 border-b border-gray-700 p-4">
      <Skeleton shape="circle" className="h-10 w-10 shrink-0" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton shape="rect" className="h-3 w-24" />
        <Skeleton shape="rect" className="h-3 w-full" />
        <Skeleton shape="rect" className="h-40 w-full" />
      </div>
    </div>
  )
}
