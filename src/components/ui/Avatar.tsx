import avatarPlaceholder from '@/assets/avatar-placeholder.jpg'

/**
 * 丸いユーザーアイコンを表示する。画像が未設定（`null` / 空文字）なら
 * 同梱のプレースホルダー画像を表示する。
 *
 * @example
 * ```tsx
 * <Avatar src={user.profileImg} alt={`${user.fullName}のアイコン`} className="h-10 w-10" />
 * ```
 */
export function Avatar({
  src,
  alt = '',
  className,
  onLoad,
}: {
  /** アイコン画像の URL。未設定ならプレースホルダーを表示する */
  src: string | null
  /** 代替テキスト。装飾として置くときは省略（空文字）でよい */
  alt?: string
  /** 大きさなどの追加クラス。丸め・背景色は常に付く */
  className: string
  /** 画像を読み込み終えたときに呼ばれる（選んだ画像のプレビューの Object URL を解放するのに使う） */
  onLoad?: () => void
}) {
  return (
    <img
      src={src === null || src === '' ? avatarPlaceholder : src}
      alt={alt}
      onLoad={onLoad}
      className={`${className} rounded-full bg-gray-700 object-cover`}
    />
  )
}
