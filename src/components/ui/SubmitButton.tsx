import type { ReactNode } from 'react'
import { useFormStatus } from 'react-dom'

import { Button } from './Button'

/**
 * 送信中は `pendingText` を表示する送信ボタン。
 *
 * `pending` は TanStack Form の `handleSubmit` で送信するフォーム向け。これは React の form action
 * ではなく `onSubmit` 経由で送信するため `useFormStatus()` が false のままになる。そうした呼び出し側は
 * `state.isSubmitting` を購読して渡す。`action={}` を使うフォームは省略すれば `useFormStatus()` にフォールバックする。
 *
 * 送信中はボタンを無効化する（二重送信を防ぐ）。`disabled` を渡すと、送信中でなくても無効にできる。
 * `type` は常に `"submit"` になる。
 *
 * @example
 * ```tsx
 * // TanStack Form（onSubmit 経由）
 * <form.Subscribe selector={(state) => state.isSubmitting}>
 *   {(isSubmitting) => (
 *     <SubmitButton pendingText="処理中..." pending={isSubmitting}>ログイン</SubmitButton>
 *   )}
 * </form.Subscribe>
 *
 * // form action（useFormStatus を使う）
 * <form action={createAction}>
 *   <SubmitButton pendingText="ポスト中...">ポストする</SubmitButton>
 * </form>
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
  /** 送信中かどうか。省略すると親 `<form action>` の `useFormStatus().pending` を使う */
  pending?: boolean
}) {
  const status = useFormStatus()
  const isPending = pending ?? status.pending
  return (
    <Button {...props} type="submit" disabled={isPending || disabled}>
      {isPending ? (pendingText ?? children) : children}
    </Button>
  )
}
