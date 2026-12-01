/**
 * 読み込み中を示す回転するスピナー。`role="status"` と「読み込み中」のラベルを持つ。
 *
 * @example
 * ```tsx
 * {isFetchingNextPage && <Spinner size="sm" />}
 * ```
 */
export function Spinner({
  size,
}: {
  /** 大きさ。`sm`（ボタン内など）/ `lg`（画面全体の読み込み） */
  size: 'sm' | 'lg'
}) {
  return (
    <span
      role="status"
      aria-label="読み込み中"
      className={`inline-block animate-spin rounded-full border-current border-t-transparent text-sky-500 ${
        size === 'sm' ? 'h-4 w-4 border-2' : 'h-10 w-10 border-4'
      }`}
    />
  )
}
