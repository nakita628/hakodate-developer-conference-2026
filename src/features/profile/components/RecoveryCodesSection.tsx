import { revalidateLogic, useForm } from '@tanstack/react-form'
import { DetailedError } from 'hono/client'
import { useId, useState } from 'react'
import * as z from 'zod'

import { SubmitButton } from '@/components/SubmitButton'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { usePostAuthTotpRecoveryCodes } from '@/hooks'

const RecoveryCodesFieldsSchema = z
  .object({
    currentPassword: z
      .string()
      .min(8, { error: 'パスワードは 8 文字以上で入力してください' })
      .max(72, { error: 'パスワードは 72 文字以内で入力してください' })
      .refine((value) => new TextEncoder().encode(value).length <= 72, {
        error: 'パスワードが長すぎます（日本語などは 1 文字で 3 バイトとして数えます）',
      }),
    secondFactorCode: z.string().regex(/^([0-9]{6}|[A-Za-z2-7]{4}(-?[A-Za-z2-7]{4}){3})$/u, {
      error: '認証アプリの 6 桁のコードか、リカバリーコードを入力してください',
    }),
  })
  .readonly()

/**
 * 編集モーダルの「リカバリーコード」の欄と、そこから開く作り直しのモーダル。
 *
 * 現在のパスワードと 2 段階認証のコードを入力して、リカバリーコードを作り直す
 * （`usePostAuthTotpRecoveryCodes()`、`POST /api/auth/totp/recovery-codes`）。成功したら、新しいコードを
 * このモーダルの中で 1 回だけ見せ、テキストファイルでダウンロードできるようにする。前のコードのうち、まだ使っていないものは使えなくなる。
 * 失敗は `regenerate.error` の状態コードから文言を選び、送信ボタンの下に出す（403 / 429 / それ以外）。
 * 閉じると入力と表示したコードを捨てる。
 *
 * ```mermaid
 * flowchart LR
 *   B[作り直すボタン] --> F[パスワード + コードのフォーム]
 *   F -->|200| L[新しいコードの一覧]
 *   F -->|失敗| E[送信ボタンの下にエラー]
 * ```
 */
export function RecoveryCodesSection() {
  const regenerate = usePostAuthTotpRecoveryCodes()
  const [open, setOpen] = useState(false)
  const [recoveryCodes, setRecoveryCodes] = useState<readonly string[] | null>(null)
  const formId = useId()
  const form = useForm({
    defaultValues: { currentPassword: '', secondFactorCode: '' },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: RecoveryCodesFieldsSchema },
    onSubmit: ({ value }) => {
      regenerate.mutate(
        { json: value },
        {
          onSuccess: (result) => {
            setRecoveryCodes(result.recoveryCodes)
          },
        },
      )
    },
  })
  const regenerateStatus: unknown =
    regenerate.error instanceof DetailedError ? regenerate.error.statusCode : undefined

  return (
    <div className="mt-6 border-t border-gray-700 pt-4">
      <p className="text-sm font-bold">リカバリーコード</p>
      <p className="mt-1 text-xs text-gray-500">
        認証アプリを使えないときのリカバリーコードを作り直します。前のコードのうち、まだ使っていないものは使えなくなります。
      </p>
      <Button
        variant="outline"
        size="sm"
        className="mt-3"
        onClick={() => {
          setOpen(true)
        }}
      >
        リカバリーコードを作り直す
      </Button>

      <Modal
        open={open}
        onClose={() => {
          setOpen(false)
          setRecoveryCodes(null)
          form.reset()
          regenerate.reset()
        }}
        title="リカバリーコードを作り直す"
      >
        {recoveryCodes !== null ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-gray-300">
              新しいリカバリーコードです。閉じると二度と表示できないので、ダウンロードして安全な場所に保管してください。
            </p>
            <ul className="grid grid-cols-2 gap-2 rounded border border-gray-700 p-4 font-mono text-sm">
              {recoveryCodes.map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ul>
            <a
              href={`data:text/plain;charset=utf-8,${encodeURIComponent(`${recoveryCodes.join('\n')}\n`)}`}
              download="recovery-codes.txt"
              className="inline-flex items-center justify-center rounded-full bg-sky-500 px-4 py-1 text-sm font-bold text-white transition-colors hover:bg-sky-600"
            >
              ダウンロード
            </a>
          </div>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void form.handleSubmit()
            }}
            noValidate
          >
            <p className="text-sm text-gray-300">
              確認のため、現在のパスワードと 2 段階認証のコードを入力してください。
            </p>
            <form.Field name="currentPassword">
              {(field) => (
                <>
                  <label className="flex flex-col gap-1 text-sm text-gray-400">
                    現在のパスワード
                    <input
                      type="password"
                      placeholder="現在のパスワード"
                      autoComplete="current-password"
                      className="flex-1 rounded border border-gray-700 bg-transparent p-2 text-base text-white outline-none focus:border-sky-500"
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
                </>
              )}
            </form.Field>
            <form.Field name="secondFactorCode">
              {(field) => (
                <>
                  <label className="flex flex-col gap-1 text-sm text-gray-400">
                    2 段階認証のコード
                    <input
                      type="text"
                      placeholder="6 桁のコードかリカバリーコード"
                      autoComplete="one-time-code"
                      className="flex-1 rounded border border-gray-700 bg-transparent p-2 text-base text-white outline-none focus:border-sky-500"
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
                        field.handleChange(event.target.value.trim())
                      }}
                    />
                  </label>
                  {field.state.meta.errors[0] !== undefined && (
                    <p id={`${formId}-${field.name}-error`} className="text-sm text-red-500">
                      {field.state.meta.errors[0].message}
                    </p>
                  )}
                </>
              )}
            </form.Field>
            <SubmitButton size="sm" pendingText="作り直し中..." pending={regenerate.isPending}>
              作り直す
            </SubmitButton>
            {regenerate.isError && (
              <p className="text-sm text-red-500">
                {regenerateStatus === 403 &&
                  '現在のパスワードか 2 段階認証のコードが正しくありません'}
                {regenerateStatus === 429 &&
                  'コードの入力が多すぎます。しばらく待ってから再度お試しください'}
                {regenerateStatus !== 403 &&
                  regenerateStatus !== 429 &&
                  'リカバリーコードを作り直せませんでした'}
              </p>
            )}
          </form>
        )}
      </Modal>
    </div>
  )
}
