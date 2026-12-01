import { revalidateLogic, useForm } from '@tanstack/react-form'
import { Link, useNavigate } from '@tanstack/react-router'
import { DetailedError } from 'hono/client'
import { useId } from 'react'
import { FaUser } from 'react-icons/fa'
import { MdPassword } from 'react-icons/md'
import { SiX } from 'react-icons/si'
import * as z from 'zod'

import { SubmitButton } from '@/components/ui/SubmitButton'
import { usePostAuthLogin } from '@/hooks'

const LoginFieldsSchema = z
  .object({
    username: z.string().regex(/^[a-zA-Z0-9_]{1,15}$/u, {
      error: 'ユーザー名は英数字とアンダースコアのみ、15 文字以内で入力してください',
    }),
    password: z
      .string({ error: 'パスワードは文字列で入力してください' })
      .min(8, { error: 'パスワードは 8 文字以上で入力してください' })
      .max(72, { error: 'パスワードは 72 文字以内で入力してください' })
      .refine((value) => new TextEncoder().encode(value).length <= 72, {
        error: 'パスワードが長すぎます（日本語などは 1 文字で 3 バイトとして数えます）',
      }),
  })
  .readonly()

/**
 * `/login` のログインフォーム。ユーザー名とパスワードを入力してログインする。アカウント作成画面
 * （`/signup`）へのリンクもある。
 *
 * - 入力の検証: TanStack Form + {@link LoginFieldsSchema}。`revalidateLogic()` なので、最初の送信までは
 *   エラーを出さず、送信後は入力のたびに検証し直す
 * - 送信: `usePostAuthLogin()`（`POST /api/auth/login`）。パスワードが合っていれば、応答の次の手順に合わせて
 *   2 段階認証の設定（`/two-factor/setup`）かコードの入力（`/two-factor/verify`）へ移る。ログインはまだ終わっていない
 * - 失敗: 401 なら「ユーザー名またはパスワードが正しくありません」、それ以外（障害・通信の失敗）は
 *   「ログインできませんでした」をフォームの下に表示する
 *
 * ```mermaid
 * sequenceDiagram
 *   actor User as ユーザー
 *   participant Form as LoginForm
 *   participant API as POST /api/auth/login
 *   participant Router
 *   User->>Form: ユーザー名 / パスワードを入力して送信
 *   Form->>Form: LoginFieldsSchema で検証（不正なら項目の下にエラー）
 *   Form->>API: login.mutateAsync({ json })
 *   alt 200
 *     API-->>Form: 次の手順（setup / verify。Cookie に 2 段階目待ちのトークン）
 *     Form->>Router: navigate（/two-factor/setup か /two-factor/verify）
 *   else 401 など
 *     API-->>Form: エラー
 *     Form-->>User: 「ユーザー名またはパスワードが正しくありません」
 *   end
 * ```
 */
export function LoginForm() {
  const navigate = useNavigate()
  const login = usePostAuthLogin()
  const formId = useId()
  const form = useForm({
    defaultValues: { username: '', password: '' },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: LoginFieldsSchema,
      onSubmitAsync: async ({ value }) => {
        try {
          const { step } = await login.mutateAsync({ json: LoginFieldsSchema.parse(value) })
          await navigate({ to: step === 'setup' ? '/two-factor/setup' : '/two-factor/verify' })
        } catch (error) {
          const status: unknown = error instanceof DetailedError ? error.statusCode : undefined
          if (status === 401) return 'ユーザー名またはパスワードが正しくありません'
          if (status === 429)
            return 'ログインの試行が多すぎます。しばらく待ってから再度お試しください'
          return 'ログインできませんでした。時間をおいて再度お試しください'
        }
        return null
      },
    },
  })

  return (
    <div className="mx-auto flex h-screen max-w-7xl items-center px-10">
      <div className="hidden flex-1 items-center justify-center lg:flex">
        <SiX className="h-auto w-2/3 text-white" />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center">
        <form
          className="flex w-full max-w-sm flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
          noValidate
        >
          <SiX className="h-12 w-12 text-white lg:hidden" />
          <h1 className="text-4xl font-extrabold">ログイン</h1>

          <form.Field name="username">
            {(field) => (
              <div className="flex flex-col gap-1">
                <label className="flex items-center gap-2 rounded border border-gray-700 px-3 py-2 focus-within:border-sky-500">
                  <FaUser className="h-5 w-5 text-gray-400" />
                  <span className="sr-only">ユーザー名</span>
                  <input
                    type="text"
                    placeholder="ユーザー名"
                    autoComplete="username"
                    className="grow bg-transparent outline-none"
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

          <form.Field name="password">
            {(field) => (
              <div className="flex flex-col gap-1">
                <label className="flex items-center gap-2 rounded border border-gray-700 px-3 py-2 focus-within:border-sky-500">
                  <MdPassword className="h-5 w-5 text-gray-400" />
                  <span className="sr-only">パスワード</span>
                  <input
                    type="password"
                    placeholder="パスワード"
                    autoComplete="current-password"
                    className="grow bg-transparent outline-none"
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

          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <SubmitButton pendingText="処理中..." pending={isSubmitting}>
                ログイン
              </SubmitButton>
            )}
          </form.Subscribe>
          <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
            {(error) => error && <p className="text-sm text-red-500">{error}</p>}
          </form.Subscribe>
        </form>

        <div className="mt-6 flex w-full max-w-sm flex-col gap-2">
          <p className="text-lg">アカウントをお持ちでない場合</p>
          <Link
            to="/signup"
            className="inline-flex w-full items-center justify-center rounded-full border border-gray-600 px-5 py-2 font-bold text-white transition-colors hover:bg-white/10"
          >
            アカウントを作成
          </Link>
        </div>
      </div>
    </div>
  )
}
