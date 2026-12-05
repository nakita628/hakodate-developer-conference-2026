import {
  differenceInDays,
  differenceInHours,
  differenceInMinutes,
  format,
  isSameYear,
} from 'date-fns'
import { ja } from 'date-fns/locale'

/**
 * 投稿日時を「たった今 / 5分 / 3時間 / 1日 / 3月10日 / 2025年3月10日」にする。`now` を受け取る純粋関数。
 *
 * 今の時刻を引数で受け取るので、同じ入力なら常に同じ結果になる。
 * `now` には、一覧を取得した時刻（TanStack Query の `dataUpdatedAt`）を渡す。
 *
 * @param createdAt - ポスト（またはコメント）の作成日時（ISO 8601）
 * @param now - 基準にする今の時刻
 * @returns 1 分未満は `たった今`、1 時間未満は `5分`、24 時間未満は `3時間`、24〜48 時間前は `1日`、
 *   それより前は今年なら `M月d日`、前の年なら `yyyy年M月d日`
 * @example
 * ```ts
 * const now = new Date('2026-03-14T12:00:00Z')
 * formatPostDate('2026-03-14T11:55:00Z', now) // => '5分'
 * formatPostDate('2026-03-10T12:00:00Z', now) // => '3月10日'
 * formatPostDate('2025-03-10T12:00:00Z', now) // => '2025年3月10日'
 * ```
 */
export function formatPostDate(createdAt: string, now: Date) {
  const created = new Date(createdAt)
  const days = differenceInDays(now, created)
  if (days > 1) {
    return format(created, isSameYear(created, now) ? 'M月d日' : 'yyyy年M月d日', { locale: ja })
  }
  if (days === 1) return '1日'
  const hours = differenceInHours(now, created)
  if (hours >= 1) return `${hours}時間`
  const minutes = differenceInMinutes(now, created)
  return minutes >= 1 ? `${minutes}分` : 'たった今'
}
