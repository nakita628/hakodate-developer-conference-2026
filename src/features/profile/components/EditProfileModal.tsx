import { revalidateLogic, useForm } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { DetailedError } from 'hono/client'
import { useId, useState } from 'react'
import toast from 'react-hot-toast'
import * as z from 'zod'

import { SubmitButton } from '@/components/SubmitButton'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import {
  getAuthMeQueryKey,
  getPostsKey,
  getUsersKey,
  useSuspenseAuthMe,
  useDeleteUsersMe,
  usePatchUsersMe,
} from '@/hooks'

import { DevicesSection } from './DevicesSection'
import { RecoveryCodesSection } from './RecoveryCodesSection'

const UpdateProfileFieldsSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, { error: '表示名を入力してください' })
      .max(50, { error: '表示名は 50 文字以内で入力してください' }),
    bio: z.string().max(160, { error: '自己紹介は 160 文字以内で入力してください' }),
    link: z
      .string()
      .max(100, { error: 'リンクは 100 文字以内で入力してください' })
      .regex(/^(https?:\/\/\S+)?$/u, {
        error: 'リンクは http:// または https:// で始まる URL を入力してください',
      }),
    currentPassword: z.union([
      z.literal(''),
      z
        .string()
        .min(8, { error: 'パスワードは 8 文字以上で入力してください' })
        .max(72, { error: 'パスワードは 72 文字以内で入力してください' })
        .refine((value) => new TextEncoder().encode(value).length <= 72, {
          error: 'パスワードが長すぎます（日本語などは 1 文字で 3 バイトとして数えます）',
        }),
    ]),
    newPassword: z.union([
      z.literal(''),
      z
        .string()
        .min(8, { error: '新しいパスワードは 8 文字以上で入力してください' })
        .max(72, { error: '新しいパスワードは 72 文字以内で入力してください' })
        .refine((value) => new TextEncoder().encode(value).length <= 72, {
          error: 'パスワードが長すぎます（日本語などは 1 文字で 3 バイトとして数えます）',
        }),
    ]),
    secondFactorCode: z.union([
      z.literal(''),
      z.string().regex(/^([0-9]{6}|[A-Za-z2-7]{4}(-?[A-Za-z2-7]{4}){3})$/u, {
        error: '認証アプリの 6 桁のコードか、リカバリーコードを入力してください',
      }),
    ]),
  })
  .readonly()
  .refine((values) => !(values.newPassword && !values.currentPassword), {
    error: 'パスワードを変更するには現在のパスワードを入力してください',
    path: ['currentPassword'],
  })
  .refine((values) => !(values.newPassword && !values.secondFactorCode), {
    error: 'パスワードを変更するには 2 段階認証のコードを入力してください',
    path: ['secondFactorCode'],
  })

const DeleteAccountFieldsSchema = z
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
 * 自分のプロフィール画面に出す「プロフィールを編集」ボタンと、そこから開く 2 つのモーダル。
 *
 * - **編集モーダル**: 表示名・自己紹介・リンク・パスワードを変更する（`usePatchUsersMe()`、
 *   `PATCH /api/users/me`）。パスワードは「新しいパスワード」を入力したときだけ送り、そのときは 2 段階認証の
 *   コードも求める（ステップアップ認証）。成功するとトーストを出してモーダルを閉じる
 * - **削除モーダル**: 編集モーダルの「アカウントを削除」から開く。現在のパスワードと 2 段階認証のコードを入力して
 *   アカウントを削除する（`useDeleteUsersMe()`、`DELETE /api/users/me`）。成功するとキャッシュを
 *   すべて破棄して `/login` へ移動する。閉じると入力をリセットする
 * - **失敗**: どちらのモーダルも、mutation の error の状態コードから文言を選び、送信ボタンの下に出す。
 *   403（現在のパスワードかコードが違う）/ 429（コードの入力が多すぎる）/ それ以外
 *
 * フォームの初期値は `useSuspenseAuthMe()` の自分の情報。カバー画像・アイコンの変更はここではなく
 * `ProfileView` で行う。
 *
 * 書き込み後のキャッシュの扱いは次のとおり:
 * - 更新: `getAuthMeQueryKey()`（`['auth', '/auth/me']`）を無効化して自分の情報（サイドバー・フォームの
 *   初期値）を、`getUsersKey()`（`['users']`）を無効化してプロフィール画面
 *   （`['users', '/users/:username', { param: { username } }]`）を、`getPostsKey()`（`['posts']`）を無効化して
 *   ポスト（投稿者の表示名が埋め込まれている）を取り直す
 * - 削除: `queryClient.clear()` で全キャッシュを消す。消えたアカウントのデータを、同じタブで
 *   次にログインした人に見せないため
 *
 * ```mermaid
 * flowchart LR
 *   U[updateMe mutation] -->|onSuccess invalidate| K1[(getAuthMeQueryKey)]
 *   U -->|onSuccess invalidate| K2[(getUsersKey)]
 *   U -->|onSuccess invalidate| K3[(getPostsKey)]
 *   D[deleteMe / アカウント削除] -->|queryClient.clear| ALL[(キャッシュをすべて破棄)]
 * ```
 */
export function EditProfileModal() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data: authUser } = useSuspenseAuthMe()
  const updateProfile = usePatchUsersMe({
    mutation: {
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: getAuthMeQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getUsersKey() }),
          queryClient.invalidateQueries({ queryKey: getPostsKey() }),
        ]),
    },
  })
  const deleteAccount = useDeleteUsersMe()
  const [open, setOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const updateFormId = useId()
  const deleteFormId = useId()
  const updateForm = useForm({
    defaultValues: {
      fullName: authUser.fullName,
      bio: authUser.bio,
      link: authUser.link,
      currentPassword: '',
      newPassword: '',
      secondFactorCode: '',
    },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: UpdateProfileFieldsSchema },
    onSubmit: ({ value, formApi }) => {
      const { fullName, bio, link, currentPassword, newPassword, secondFactorCode } = value
      updateProfile.mutate(
        {
          form: {
            fullName,
            bio,
            link,
            ...(newPassword && currentPassword
              ? { currentPassword, newPassword, secondFactorCode }
              : {}),
          },
        },
        {
          onSuccess: () => {
            toast.success('プロフィールを更新しました')
            formApi.resetField('currentPassword')
            formApi.resetField('newPassword')
            formApi.resetField('secondFactorCode')
            setOpen(false)
          },
        },
      )
    },
  })
  const updateStatus: unknown =
    updateProfile.error instanceof DetailedError ? updateProfile.error.statusCode : undefined

  const deleteForm = useForm({
    defaultValues: { currentPassword: '', secondFactorCode: '' },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: DeleteAccountFieldsSchema },
    onSubmit: ({ value }) => {
      deleteAccount.mutate(
        { json: value },
        {
          onSuccess: () => {
            queryClient.clear()
            toast.success('アカウントを削除しました')
            void navigate({ to: '/login' })
          },
        },
      )
    },
  })
  const deleteStatus: unknown =
    deleteAccount.error instanceof DetailedError ? deleteAccount.error.statusCode : undefined

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setOpen(true)
        }}
      >
        プロフィールを編集
      </Button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false)
          updateForm.reset()
          updateProfile.reset()
        }}
        title="プロフィールを編集"
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void updateForm.handleSubmit()
          }}
          noValidate
        >
          <div className="flex flex-col gap-1">
            <updateForm.Field name="fullName">
              {(field) => (
                <>
                  <label className="flex flex-col gap-1 text-sm text-gray-400">
                    表示名
                    <input
                      type="text"
                      placeholder="表示名"
                      className="flex-1 rounded border border-gray-700 bg-transparent p-2 text-base text-white outline-none focus:border-sky-500"
                      name={field.name}
                      aria-invalid={field.state.meta.errors.length > 0}
                      aria-describedby={
                        field.state.meta.errors[0] !== undefined
                          ? `${updateFormId}-${field.name}-error`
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
                    <p id={`${updateFormId}-${field.name}-error`} className="text-sm text-red-500">
                      {field.state.meta.errors[0].message}
                    </p>
                  )}
                </>
              )}
            </updateForm.Field>
          </div>
          <div className="flex flex-col gap-1">
            <updateForm.Field name="bio">
              {(field) => (
                <>
                  <label className="flex flex-col gap-1 text-sm text-gray-400">
                    自己紹介
                    <textarea
                      placeholder="自己紹介"
                      className="flex-1 rounded border border-gray-700 bg-transparent p-2 text-base text-white outline-none focus:border-sky-500"
                      name={field.name}
                      aria-invalid={field.state.meta.errors.length > 0}
                      aria-describedby={
                        field.state.meta.errors[0] !== undefined
                          ? `${updateFormId}-${field.name}-error`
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
                    <p id={`${updateFormId}-${field.name}-error`} className="text-sm text-red-500">
                      {field.state.meta.errors[0].message}
                    </p>
                  )}
                </>
              )}
            </updateForm.Field>
          </div>
          <div className="flex flex-col gap-1">
            <updateForm.Field name="link">
              {(field) => (
                <>
                  <label className="flex flex-col gap-1 text-sm text-gray-400">
                    リンク
                    <input
                      type="text"
                      placeholder="リンク"
                      className="flex-1 rounded border border-gray-700 bg-transparent p-2 text-base text-white outline-none focus:border-sky-500"
                      name={field.name}
                      aria-invalid={field.state.meta.errors.length > 0}
                      aria-describedby={
                        field.state.meta.errors[0] !== undefined
                          ? `${updateFormId}-${field.name}-error`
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
                    <p id={`${updateFormId}-${field.name}-error`} className="text-sm text-red-500">
                      {field.state.meta.errors[0].message}
                    </p>
                  )}
                </>
              )}
            </updateForm.Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="flex flex-1 flex-col gap-1">
              <updateForm.Field name="currentPassword">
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
                            ? `${updateFormId}-${field.name}-error`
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
                      <p
                        id={`${updateFormId}-${field.name}-error`}
                        className="text-sm text-red-500"
                      >
                        {field.state.meta.errors[0].message}
                      </p>
                    )}
                  </>
                )}
              </updateForm.Field>
            </div>
            <div className="flex flex-1 flex-col gap-1">
              <updateForm.Field name="newPassword">
                {(field) => (
                  <>
                    <label className="flex flex-col gap-1 text-sm text-gray-400">
                      新しいパスワード
                      <input
                        type="password"
                        placeholder="新しいパスワード"
                        autoComplete="new-password"
                        className="flex-1 rounded border border-gray-700 bg-transparent p-2 text-base text-white outline-none focus:border-sky-500"
                        name={field.name}
                        aria-invalid={field.state.meta.errors.length > 0}
                        aria-describedby={
                          field.state.meta.errors[0] !== undefined
                            ? `${updateFormId}-${field.name}-error`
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
                      <p
                        id={`${updateFormId}-${field.name}-error`}
                        className="text-sm text-red-500"
                      >
                        {field.state.meta.errors[0].message}
                      </p>
                    )}
                  </>
                )}
              </updateForm.Field>
            </div>
            <div className="flex flex-1 flex-col gap-1">
              <updateForm.Field name="secondFactorCode">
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
                            ? `${updateFormId}-${field.name}-error`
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
                      <p
                        id={`${updateFormId}-${field.name}-error`}
                        className="text-sm text-red-500"
                      >
                        {field.state.meta.errors[0].message}
                      </p>
                    )}
                  </>
                )}
              </updateForm.Field>
            </div>
          </div>
          <SubmitButton size="sm" pendingText="更新中..." pending={updateProfile.isPending}>
            保存
          </SubmitButton>
          {updateProfile.isError && (
            <p className="text-sm text-red-500">
              {updateStatus === 403 && '現在のパスワードか 2 段階認証のコードが正しくありません'}
              {updateStatus === 429 &&
                'コードの入力が多すぎます。しばらく待ってから再度お試しください'}
              {updateStatus !== 403 && updateStatus !== 429 && '更新できませんでした'}
            </p>
          )}
        </form>

        <DevicesSection />

        <RecoveryCodesSection />

        <div className="mt-6 border-t border-gray-700 pt-4">
          <p className="text-sm font-bold text-red-500">危険な操作</p>
          <p className="mt-1 text-xs text-gray-500">
            アカウントを削除すると、すべてのポスト・リポスト・フォローが消去されます。この操作は取り消せません。
          </p>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              updateForm.reset()
              updateProfile.reset()
              setDeleteOpen(true)
            }}
            className="mt-3 cursor-pointer rounded-full border border-red-600 px-4 py-1 text-sm font-bold text-red-500 transition-colors hover:bg-red-600/10"
          >
            アカウントを削除
          </button>
        </div>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => {
          setDeleteOpen(false)
          deleteForm.reset()
          deleteAccount.reset()
        }}
        title="アカウントを削除"
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void deleteForm.handleSubmit()
          }}
          noValidate
        >
          <p className="text-sm text-gray-300">
            本当にアカウントを削除しますか？この操作は取り消せません。確認のため、現在のパスワードと
            2 段階認証のコードを入力してください。
          </p>
          <deleteForm.Field name="currentPassword">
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
                        ? `${deleteFormId}-${field.name}-error`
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
                  <p id={`${deleteFormId}-${field.name}-error`} className="text-sm text-red-500">
                    {field.state.meta.errors[0].message}
                  </p>
                )}
              </>
            )}
          </deleteForm.Field>
          <deleteForm.Field name="secondFactorCode">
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
                        ? `${deleteFormId}-${field.name}-error`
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
                  <p id={`${deleteFormId}-${field.name}-error`} className="text-sm text-red-500">
                    {field.state.meta.errors[0].message}
                  </p>
                )}
              </>
            )}
          </deleteForm.Field>
          <SubmitButton
            variant="danger"
            size="sm"
            pendingText="削除中..."
            pending={deleteAccount.isPending}
          >
            完全に削除する
          </SubmitButton>
          {deleteAccount.isError && (
            <p className="text-sm text-red-500">
              {deleteStatus === 403 && '現在のパスワードか 2 段階認証のコードが正しくありません'}
              {deleteStatus === 429 &&
                'コードの入力が多すぎます。しばらく待ってから再度お試しください'}
              {deleteStatus !== 403 &&
                deleteStatus !== 429 &&
                'アカウントを削除できませんでした。時間をおいて再度お試しください'}
            </p>
          )}
        </form>
      </Modal>
    </>
  )
}
