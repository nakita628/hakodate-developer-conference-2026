/** 形。`rect`（角を少し丸めた箱。文字や画像の代わり）/ `circle`（丸。アイコンの代わり） */
type Shape = 'rect' | 'circle'

const shapes = {
  rect: 'rounded',
  circle: 'rounded-full',
} as const satisfies Record<Shape, string>

/**
 * 読み込み中のプレースホルダーの灰色の箱 1 つ。点滅（`animate-pulse`）は並べる側の親に付ける。
 *
 * @example
 * ```tsx
 * <div className="animate-pulse">
 *   <Skeleton shape="circle" className="h-10 w-10" />
 *   <Skeleton shape="rect" className="h-3 w-24" />
 * </div>
 * ```
 */
export function Skeleton({
  shape,
  className,
}: {
  shape: Shape
  /** 大きさ・余白などの追加クラス。背景色と角の丸めは常に付く */
  className: string
}) {
  return <div className={`${className} ${shapes[shape]} bg-gray-700`} />
}
