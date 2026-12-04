import { revalidateLogic, useForm } from '@tanstack/react-form'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { DetailedError } from 'hono/client'
import { useId } from 'react'
import toast from 'react-hot-toast'
import { FaUser } from 'react-icons/fa'
import { MdDriveFileRenameOutline, MdOutlineMail, MdPassword } from 'react-icons/md'
import { SiX } from 'react-icons/si'
import * as z from 'zod'

import { SubmitButton } from '@/components/SubmitButton'
import { usePostAuthSignup } from '@/hooks'

const SignupFieldsSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email({ error: 'メールアドレスの形式が正しくありません' })),
    username: z.string().regex(/^[a-zA-Z0-9_]{1,15}$/u, {
      error: 'ユーザー名は英数字とアンダースコアのみ、15 文字以内で入力してください',
    }),
    fullName: z
      .string()
      .trim()
      .min(1, { error: '表示名を入力してください' })
      .max(50, { error: '表示名は 50 文字以内で入力してください' }),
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
 * `/signup` のアカウント作成フォーム。メールアドレス・ユーザー名・表示名・パスワードを入力して
 * アカウントを作り、そのままログイン状態になる。ログイン画面（`/login`）へのリンクもある。
 *
 * - 入力の検証: TanStack Form + {@link SignupFieldsSchema}。最初の送信まではエラーを出さず、
 *   送信後は入力のたびに検証し直す（`revalidateLogic()`）
 * - 送信: `usePostAuthSignup()`（`POST /api/auth/signup`）。成功したら、2 段階認証の設定（`/two-factor/setup`）へ移る。
 *   2 段階認証は必須なので、設定が終わるまでログインにはならない
 * - メールの trim・小文字化と表示名の trim はサーバーの契約（`EmailSchema` / `FullNameSchema`）が行う
 * - 失敗: `signup.error` の状態コードから文言を選び、フォームの下に表示する。409（ユーザー名か
 *   メールアドレスが使用済み）とそれ以外でメッセージを分ける
 *
 * ```mermaid
 * sequenceDiagram
 *   actor User as ユーザー
 *   participant Form as SignupForm
 *   participant API as POST /api/auth/signup
 *   participant Router
 *   User->>Form: 4 項目を入力して送信
 *   Form->>Form: SignupFieldsSchema で検証
 *   Form->>API: signup.mutate({ json })
 *   alt 201
 *     API-->>Form: 次の手順（setup。Cookie に 2 段階目待ちのトークン）
 *     Form-->>User: toast「アカウントを作成しました」
 *     Form->>Router: navigate({ to: '/two-factor/setup' })
 *   else 409
 *     Form-->>User: 「そのユーザー名またはメールアドレスは既に使われています」
 *   else その他（422 / 5xx / 通信失敗）
 *     Form-->>User: 「アカウントを作成できませんでした」
 *   end
 * ```
 */
export function SignupForm() {
  const navigate = useNavigate()
  // ログイン画面から来たときの戻り先。2 段階認証の設定画面へ引き継ぐ
  const search = useSearch({ from: '/signup' })
  const signup = usePostAuthSignup()
  const formId = useId()
  const form = useForm({
    defaultValues: { email: '', username: '', fullName: '', password: '' },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: SignupFieldsSchema },
    onSubmit: ({ value }) => {
      signup.mutate(
        { json: value },
        {
          onSuccess: () => {
            toast.success('アカウントを作成しました。続けて 2 段階認証を設定してください')
            void navigate({ to: '/two-factor/setup', search })
          },
        },
      )
    },
  })
  const signupStatus: unknown =
    signup.error instanceof DetailedError ? signup.error.statusCode : undefined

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
          <h1 className="text-4xl font-extrabold">今すぐ参加しましょう</h1>

          <form.Field name="email">
            {(field) => (
              <div className="flex flex-col gap-1">
                <label className="flex items-center gap-2 rounded border border-gray-700 px-3 py-2 focus-within:border-sky-500">
                  <MdOutlineMail className="h-5 w-5 text-gray-400" />
                  <span className="sr-only">メールアドレス</span>
                  <input
                    type="email"
                    placeholder="メールアドレス"
                    autoComplete="email"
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

          <div className="flex flex-wrap gap-4">
            <form.Field name="username">
              {(field) => (
                <div className="flex flex-1 flex-col gap-1">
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
            <form.Field name="fullName">
              {(field) => (
                <div className="flex flex-1 flex-col gap-1">
                  <label className="flex items-center gap-2 rounded border border-gray-700 px-3 py-2 focus-within:border-sky-500">
                    <MdDriveFileRenameOutline className="h-5 w-5 text-gray-400" />
                    <span className="sr-only">表示名</span>
                    <input
                      type="text"
                      placeholder="表示名"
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
          </div>

          <form.Field name="password">
            {(field) => (
              <div className="flex flex-col gap-1">
                <label className="flex items-center gap-2 rounded border border-gray-700 px-3 py-2 focus-within:border-sky-500">
                  <MdPassword className="h-5 w-5 text-gray-400" />
                  <span className="sr-only">パスワード</span>
                  <input
                    type="password"
                    placeholder="パスワード"
                    autoComplete="new-password"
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

          <SubmitButton pendingText="処理中..." pending={signup.isPending}>
            アカウントを作成
          </SubmitButton>
          {signup.isError && (
            <p className="text-sm text-red-500">
              {signupStatus === 409 && 'そのユーザー名またはメールアドレスは既に使われています'}
              {signupStatus === 429 &&
                'アカウントの作成が多すぎます。しばらく待ってから再度お試しください'}
              {signupStatus !== 409 && signupStatus !== 429 && 'アカウントを作成できませんでした'}
            </p>
          )}
        </form>

        <div className="mt-6 flex w-full max-w-sm flex-col gap-2">
          <p className="text-lg">すでにアカウントをお持ちの場合</p>
          <Link
            to="/login"
            search={search}
            className="inline-flex w-full items-center justify-center rounded-full border border-gray-600 px-5 py-2 font-bold text-white transition-colors hover:bg-white/10"
          >
            ログイン
          </Link>
        </div>
      </div>
    </div>
  )
}
