import { Skeleton } from '@/components/ui/Skeleton'

/**
 * プロフィール画面の上部（名前・カバー画像・アイコン）の読み込み中プレースホルダー。
 * `/profile/$username` ルートの `pendingComponent` で使う。
 */
export function ProfileHeaderSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-2 p-4">
      <Skeleton shape="rect" className="h-4 w-32" />
      <Skeleton shape="rect" className="h-52 w-full" />
      <Skeleton shape="circle" className="-mt-12 h-24 w-24 border-4 border-black" />
      <Skeleton shape="rect" className="mt-2 h-4 w-40" />
      <Skeleton shape="rect" className="h-3 w-24" />
    </div>
  )
}
