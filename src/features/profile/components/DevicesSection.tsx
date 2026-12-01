import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import toast from 'react-hot-toast'

import { Button } from '@/components/ui/Button'
import {
  getAuthDevicesQueryKey,
  useAuthDevices,
  useDeleteAuthDevicesId,
  usePostAuthLogoutAll,
} from '@/hooks'

/**
 * 編集モーダルの「ログイン中の端末」の欄。端末ごとに、ブラウザ・IP アドレス・最後に使った日時を並べる
 * （`useAuthDevices()`、`GET /api/auth/devices`。最後に使った順）。
 *
 * - この端末には「この端末」と出し、ログアウトのボタンは出さない（この端末はサイドバーのログアウトを使う）
 * - ほかの端末は「ログアウト」で取り消す（`useDeleteAuthDevicesId()`）。成功したら一覧を取り直す。
 *   その端末は、アクセストークンの期限（最大 15 分）でログイン画面に戻る
 * - 「すべての端末からログアウト」（`usePostAuthLogoutAll()`）は、この端末も含めて取り消し、
 *   キャッシュをすべて捨てて `/login` へ移る
 *
 * ```mermaid
 * flowchart LR
 *   L[useAuthDevices] --> R[端末の一覧]
 *   R -->|ログアウト| D[useDeleteAuthDevicesId] -->|invalidate| K[(getAuthDevicesQueryKey)]
 *   A[すべての端末からログアウト] -->|queryClient.clear| ALL[(キャッシュをすべて破棄)]
 * ```
 */
export function DevicesSection() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const devices = useAuthDevices()
  const deleteDevice = useDeleteAuthDevicesId({
    mutation: {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getAuthDevicesQueryKey() }),
    },
  })
  const logoutAll = usePostAuthLogoutAll()

  return (
    <div className="mt-6 border-t border-gray-700 pt-4">
      <p className="text-sm font-bold">ログイン中の端末</p>
      {devices.isPending && <p className="mt-2 text-xs text-gray-500">読み込み中...</p>}
      {devices.isError && (
        <p className="mt-2 text-xs text-red-500">端末の一覧を読み込めませんでした</p>
      )}
      {devices.data !== undefined && (
        <ul className="mt-2 flex flex-col gap-2" aria-label="ログイン中の端末">
          {devices.data.map((device) => (
            <li
              key={device.id}
              className="flex items-center justify-between gap-2 rounded border border-gray-700 p-2"
            >
              <div className="min-w-0 text-xs">
                <p className="truncate text-gray-200">{device.userAgent ?? '不明なブラウザ'}</p>
                <p className="text-gray-500">
                  {device.ip ?? '不明な IP アドレス'} ・ 最後に使った日時{' '}
                  <time dateTime={device.lastUsedAt}>
                    {format(new Date(device.lastUsedAt), 'yyyy/M/d H:mm', { locale: ja })}
                  </time>
                </p>
              </div>
              {device.current ? (
                <span className="shrink-0 text-xs font-bold text-sky-500">この端末</span>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={deleteDevice.isPending}
                  onClick={() => {
                    deleteDevice.mutate(
                      { param: { id: device.id } },
                      {
                        onSuccess: () => {
                          toast.success('端末をログアウトしました')
                        },
                        onError: () => {
                          toast.error('ログアウトできませんでした')
                        },
                      },
                    )
                  }}
                >
                  ログアウト
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-gray-500">
        この端末を含む、すべての端末からログアウトします。ほかの端末は 15
        分以内にログアウトされます。
      </p>
      <Button
        variant="outline"
        size="sm"
        className="mt-3"
        disabled={logoutAll.isPending}
        onClick={() => {
          logoutAll.mutate(undefined, {
            onSuccess: () => {
              queryClient.clear()
              toast.success('すべての端末からログアウトしました')
              void navigate({ to: '/login' })
            },
            onError: () => {
              toast.error('ログアウトできませんでした')
            },
          })
        }}
      >
        すべての端末からログアウト
      </Button>
    </div>
  )
}
