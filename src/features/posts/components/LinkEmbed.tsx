import { useLinkPreview } from '@/hooks'

/**
 * ポスト本文中の URL を OGP カードとして埋め込む。プレビューが取れない（タイトルも画像もない）
 * 場合は何も描画しない。
 *
 * `useLinkPreview()`（`GET /api/link-preview`）で OGP を取得する。Suspense を使わないので、取得中や
 * 失敗時も何も表示せず、ポスト本体の表示は待たせない。カードをクリックすると新しいタブで開く。
 *
 * キーは `['link-preview', '/link-preview', { query: { url } }]`。URL がキーに入るので、同じ URL を
 * 含むポストが何件あってもキャッシュを共有し、取得は 1 回で済む。OGP はめったに変わらないので
 * `staleTime` を 1 時間にし、取れない URL は `retry: false` で再試行しない。書き込みで変わるデータでは
 * ないので、どこからも無効化しない。
 *
 * @example
 * ```tsx
 * <LinkEmbed url="https://example.com" />
 * ```
 */
export function LinkEmbed({
  url,
}: {
  /** プレビューを表示する URL（本文から取り出したもの） */
  url: string
}) {
  const { data } = useLinkPreview(
    { query: { url } },
    {
      query: {
        staleTime: 1000 * 60 * 60,
        retry: false,
      },
    },
  )

  if (data === undefined || ((data.title ?? '') === '' && (data.image ?? '') === '')) return null
  const title = data.title ?? ''

  return (
    <a
      href={data.url}
      target="_blank"
      rel="noopener noreferrer"
      className="w-fit max-w-[min(24rem,100%)] overflow-hidden rounded-2xl border border-gray-700 hover:bg-gray-900"
    >
      {data.image !== null && data.image !== '' && (
        <img
          src={data.image}
          alt={title === '' ? 'リンクのプレビュー画像' : ''}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          className="max-h-52 w-full object-cover"
        />
      )}
      <div className="flex flex-col gap-0.5 p-3">
        {data.siteName !== null && data.siteName !== '' && (
          <span className="text-xs text-gray-500">{data.siteName}</span>
        )}
        {title !== '' && <span className="text-sm font-bold">{title}</span>}
        {data.description !== null && data.description !== '' && (
          <span className="line-clamp-2 text-sm text-gray-500">{data.description}</span>
        )}
      </div>
    </a>
  )
}
