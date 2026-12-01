import type { ButtonHTMLAttributes } from 'react'

/** 見た目の種類。`primary`（青・主要な操作）/ `white`（白地）/ `outline`（枠線のみ）/ `danger`（赤・取り消せない操作） */
type Variant = 'primary' | 'outline' | 'white' | 'danger'
/** 大きさ。`sm`（小さめ・一覧の中など）/ `md`（既定） */
type Size = 'sm' | 'md'

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-bold transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer'

const variants = {
  primary: 'bg-sky-500 text-white hover:bg-sky-600',
  white: 'bg-white text-black hover:bg-gray-200',
  outline: 'border border-gray-600 text-white hover:bg-white/10',
  danger: 'bg-red-600 text-white hover:bg-red-700',
} as const satisfies Record<Variant, string>

const sizes = {
  sm: 'px-4 py-1 text-sm',
  md: 'px-5 py-2',
} as const satisfies Record<Size, string>

/**
 * アプリ共通の丸いボタン。`<button>` の属性はそのまま渡せる。
 *
 * `type` の既定は `"button"`（フォームの中に置いても誤って送信しない）。送信ボタンには
 * `SubmitButton` を使う。`className` は既定のクラスの後ろに足される。
 * 色は `variant` で選ぶ。Tailwind は同じプロパティのクラスを名前の順に CSS へ出すので、`className` で
 * `bg-*` を足しても既定の色に負けることがある。
 *
 * @example
 * ```tsx
 * <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
 *   プロフィールを編集
 * </Button>
 * ```
 */
export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  /** 見た目の種類（既定 `primary`） */
  variant?: Variant
  /** 大きさ（既定 `md`） */
  size?: Size
}) {
  return (
    <button
      type="button"
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  )
}
