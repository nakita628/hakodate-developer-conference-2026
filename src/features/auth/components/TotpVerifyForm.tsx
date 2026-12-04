import { revalidateLogic, useForm } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { DetailedError } from 'hono/client'
import { useId } from 'react'
import * as z from 'zod'

import { SubmitButton } from '@/components/SubmitButton'
import { getAuthMeQueryKey, usePostAuthTotpVerify } from '@/hooks'

const VerifyFieldsSchema = z
  .object({
    code: z.string().regex(/^(\d{6}|[A-Za-z2-7]{4}(-?[A-Za-z2-7]{4}){3})$/u, {
      error: '6 桁のコードか、リカバリーコードを入力してください',
    }),
  })
  .readonly()

/**
 * ログインの 2 段階目（`/two-factor/verify`）。認証アプリの 6 桁のコードか、リカバリーコードを入れてもらう
 * （`usePostAuthTotpVerify()`、`POST /api/auth/totp/verify`）。合っていればログイン済みになり、戻り先
 * （search の `redirect`。なければホーム）へ移る。
 */
export function TotpVerifyForm() {
  const navigate = useNavigate()
  const search = useSearch({ from: '/two-factor/verify' })
  const queryClient = useQueryClient()
  const verify = usePostAuthTotpVerify()
  const formId = useId()
  const form = useForm({
    defaultValues: { code: '' },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: VerifyFieldsSchema },
    onSubmit: ({ value }) => {
      verify.mutate(
        { json: value },
        {
          onSuccess: (user) => {
            queryClient.setQueryData(getAuthMeQueryKey(), user)
            void navigate({ href: search.redirect ?? '/' })
          },
        },
      )
    },
  })
  const verifyStatus: unknown =
    verify.error instanceof DetailedError ? verify.error.statusCode : undefined

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-extrabold">2 段階認証</h1>
      <p className="text-sm text-gray-400">
        認証アプリに表示された 6
        桁のコードを入力してください。認証アプリを使えないときは、リカバリーコードを入力できます。
      </p>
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
                コード
                <input
                  type="text"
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
                    field.handleChange(event.target.value.trim())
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
        <SubmitButton pendingText="確認中..." pending={verify.isPending}>
          ログイン
        </SubmitButton>
        {verify.isError && (
          <p className="text-sm text-red-500">
            {verifyStatus === 401 &&
              'コードが正しくありません。時間が経っている場合は、ログインからやり直してください'}
            {verifyStatus === 429 &&
              'コードの入力が多すぎます。しばらく待ってから再度お試しください'}
            {verifyStatus !== 401 &&
              verifyStatus !== 429 &&
              'ログインできませんでした。時間をおいて再度お試しください'}
          </p>
        )}
      </form>
      <Link to="/login" search={search} className="text-sm text-sky-500 hover:underline">
        ログインからやり直す
      </Link>
    </div>
  )
}
