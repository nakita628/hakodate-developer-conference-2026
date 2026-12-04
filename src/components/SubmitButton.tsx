import type { ReactNode } from 'react'

import { Button } from '@/components/ui/Button'

/**
 * 送信中は `pendingText` を表示する送信ボタン（`Button` を `type="submit"` で使う組み合わせ）。
 *
 * 送信中はボタンを無効化する（二重送信を防ぐ）。`disabled` を渡すと、送信中でなくても無効にできる。
 * `type` は常に `"submit"` になる。
 *
 * @example
 * ```tsx
 * // TanStack Form
 * <form.Subscribe selector={(state) => state.isSubmitting}>
 *   {(isSubmitting) => (
 *     <SubmitButton pendingText="処理中..." pending={isSubmitting}>ログイン</SubmitButton>
 *   )}
 * </form.Subscribe>
 *
 * // mutation
 * <SubmitButton pendingText="ポスト中..." pending={createPost.isPending}>ポストする</SubmitButton>
 * ```
 */
export function SubmitButton({
  children,
  pendingText,
  pending,
  disabled,
  ...props
}: React.ComponentProps<typeof Button> & {
  /** 送信中に `children` の代わりに表示するもの。省略すると `children` のまま */
  pendingText?: ReactNode
  /** 送信中かどうか */
  pending: boolean
}) {
  return (
    <Button {...props} type="submit" disabled={pending || disabled}>
      {pending ? (pendingText ?? children) : children}
    </Button>
  )
}
