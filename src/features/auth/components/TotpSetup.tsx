import { revalidateLogic, useForm } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { DetailedError } from 'hono/client'
import { useId, useState } from 'react'
import { renderSVG } from 'uqr'
import * as z from 'zod'

import { SubmitButton } from '@/components/SubmitButton'
import { Button } from '@/components/ui/Button'
import { getAuthMeQueryKey, usePostAuthTotpConfirm } from '@/hooks'

const ConfirmFieldsSchema = z
  .object({
    code: z.string().regex(/^\d{6}$/u, { error: '6 桁の数字を入力してください' }),
  })
  .readonly()

/**
 * 2 段階認証の設定画面（`/two-factor/setup`）。アカウントを作ったあとと、未設定のユーザーがログインしたときに出る。
 *
 * 1. QR コード（読み取れないときはコピーしたセットアップキー）を認証アプリに登録してもらう
 * 2. 認証アプリに表示された 6 桁のコードを入れてもらう（`usePostAuthTotpConfirm()`、`POST /api/auth/totp/confirm`）
 * 3. 合っていれば、この時点でログイン済みになる。リカバリーコードを 1 回だけ見せ（テキストファイルでダウンロードできる）、「続ける」で戻り先
 *    （search の `redirect`。なければホーム）へ移る
 *
 * @param props.secret - 秘密の値（base32）
 * @param props.uri - 認証アプリに読み取らせる URI（otpauth://）
 */
export function TotpSetup({ secret, uri }: { secret: string; uri: string }) {
  const navigate = useNavigate()
  const search = useSearch({ from: '/two-factor/setup' })
  const queryClient = useQueryClient()
  const confirm = usePostAuthTotpConfirm()
  const [recoveryCodes, setRecoveryCodes] = useState<readonly string[] | null>(null)
  const [copied, setCopied] = useState(false)
  const formId = useId()
  const form = useForm({
    defaultValues: { code: '' },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: ConfirmFieldsSchema },
    onSubmit: ({ value }) => {
      confirm.mutate(
        { json: value },
        {
          onSuccess: (enrollment) => {
            queryClient.setQueryData(getAuthMeQueryKey(), enrollment.user)
            setRecoveryCodes(enrollment.recoveryCodes)
          },
        },
      )
    },
  })
  const confirmStatus: unknown =
    confirm.error instanceof DetailedError ? confirm.error.statusCode : undefined

  if (recoveryCodes !== null) {
    return (
      <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6">
        <h1 className="text-2xl font-extrabold">リカバリーコード</h1>
        <p className="text-sm text-gray-400">
          認証アプリを使えなくなったときに、6 桁のコードの代わりに 1
          回ずつ使えます。この画面を閉じると
          二度と表示できないので、ダウンロードして安全な場所に保管してください。
        </p>
        <ul className="grid grid-cols-2 gap-2 rounded border border-gray-700 p-4 font-mono">
          {recoveryCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <a
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(`${recoveryCodes.join('\n')}\n`)}`}
          download="recovery-codes.txt"
          className="inline-flex items-center justify-center rounded-full bg-sky-500 px-5 py-2 font-bold text-white transition-colors hover:bg-sky-600"
        >
          ダウンロード
        </a>
        <Button
          variant="outline"
          onClick={() => {
            void navigate({ href: search.redirect ?? '/' })
          }}
        >
          続ける
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-extrabold">2 段階認証を設定する</h1>
      <p className="text-sm text-gray-400">
        Google Authenticator などの認証アプリで、この QR コードを読み取ってください。
      </p>
      <img
        src={`data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(uri))}`}
        alt="認証アプリに読み取らせる QR コード"
        className="mx-auto h-48 w-48 rounded bg-white p-2"
      />
      <p className="text-sm text-gray-400">
        QR
        コードを読み取れないとき（この端末で認証アプリを使うときなど）は、次のキーをコピーし、認証アプリの「セットアップキーを入力」から貼り付けてください。
      </p>
      <div className="flex items-center gap-2">
        <code
          aria-label="セットアップキー"
          className="flex-1 rounded border border-gray-700 p-2 text-center break-all"
        >
          {secret}
        </code>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            navigator.clipboard
              .writeText(secret)
              .then(() => {
                setCopied(true)
                return undefined
              })
              .catch(() => undefined)
          }}
        >
          {copied ? 'コピーしました' : 'コピー'}
        </Button>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
        noValidate
      >
        <form.Field name="code">
          {(field) => (
            <div className="flex flex-col gap-1">
              <label className="flex flex-col gap-1 text-sm text-gray-400">
                認証アプリに表示された 6 桁のコード
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className="rounded border border-gray-700 bg-transparent p-2 text-base text-white outline-none focus:border-sky-500"
                  name={field.name}
                  aria-invalid={field.state.meta.errors.length > 0}
                  aria-describedby={
                    field.state.meta.errors[0] !== undefined
                      ? `${formId}-${field.name}-error`
                      : undefined
                  }
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    field.handleChange(event.target.value)
                  }}
                />
              </label>
              {field.state.meta.errors[0] !== undefined && (
                <p id={`${formId}-${field.name}-error`} className="text-sm text-red-500">
                  {field.state.meta.errors[0].message}
                </p>
              )}
            </div>
          )}
        </form.Field>
        <SubmitButton pendingText="確認中..." pending={confirm.isPending}>
          確認する
        </SubmitButton>
        {confirm.isError && (
          <p className="text-sm text-red-500">
            {confirmStatus === 401 &&
              'コードが正しくありません。時間が経っている場合は、ログインからやり直してください'}
            {confirmStatus === 429 &&
              'コードの入力が多すぎます。しばらく待ってから再度お試しください'}
            {confirmStatus !== 401 &&
              confirmStatus !== 429 &&
              '設定できませんでした。時間をおいて再度お試しください'}
          </p>
        )}
      </form>
    </div>
  )
}
