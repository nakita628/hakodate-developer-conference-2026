import bcrypt from 'bcryptjs'
import { eq, or } from 'drizzle-orm'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { Effect } from 'effect'
import * as z from 'zod'

import { BCRYPT_ROUNDS } from '@/api/constants'
import { DatabaseError } from '@/api/errors'
import { db } from '@/api/infra'
import { users } from '@/db'

const CreatePasswordHashInput = z
  .object({
    plain: z.union([z.string().brand<'Password'>(), z.string().brand<'NewPassword'>()]).meta({
      description:
        'ハッシュ化する平文。新規登録の Password とパスワード変更の NewPassword の両方を受け取る。この形のままデータベースに届くことはない。',
      example: 'correct-horse-battery-staple',
    }),
  })
  .readonly()
  .meta({
    description: 'パスワードハッシュを作成する入力',
    example: { plain: 'correct-horse-battery-staple' },
  })

/**
 * 平文のパスワードを bcrypt（コスト BCRYPT_ROUNDS）でハッシュ化する。D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * 新規登録とパスワード変更で使い、結果を users.password に保存する。
 *
 * ```mermaid
 * flowchart LR
 *   P[plain] --> H[bcrypt.hash<br/>コスト BCRYPT_ROUNDS] --> R[ハッシュ文字列<br/>$2b$...]
 * ```
 *
 * @param input.plain - ハッシュ化する平文のパスワード（新規登録の Password か、変更後の NewPassword）
 * @returns bcrypt のハッシュ文字列（`$2b$...`）を返す Effect（失敗しない）
 */
export function createPasswordHash(input: z.infer<typeof CreatePasswordHashInput>) {
  const { plain } = input
  return Effect.promise(() => bcrypt.hash(plain, BCRYPT_ROUNDS))
}

const ReadPasswordVerificationInput = z
  .object({
    plain: z.string().brand<'Password'>().meta({
      description:
        '照合する平文（今のパスワード）。NewPassword を渡すと型エラーになるので、パスワード変更で現在のものと新しいものを取り違えられない。この形のままデータベースに届くことはない。',
      example: 'correct-horse-battery-staple',
    }),
    hashed: z.union([z.string(), z.undefined()]).meta({
      description: '照合に使う保存済みハッシュ。該当アカウントがなければ undefined。',
      example: '$2b$10$K8HcQ0m1Vb2Wd3Xe4Yf5Zu',
    }),
  })
  .readonly()
  .meta({
    description: 'パスワードを照合する入力',
    example: { plain: 'correct-horse-battery-staple', hashed: '$2b$10$K8HcQ0m1Vb2Wd3Xe4Yf5Zu' },
  })

/**
 * 平文のパスワードを、保存済みの bcrypt ハッシュと照合する。D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * hashed が undefined（該当ユーザーがいない）なら false を返すので、呼び出し側は「ユーザーがいない」と
 * 「パスワードが違う」を同じ 401 にまとめられる。そのときも同じコスト（BCRYPT_ROUNDS）で bcrypt.hash を
 * 実行し、応答時間からユーザーの有無を推測されないようにする。
 *
 * ```mermaid
 * flowchart TD
 *   I[plain / hashed] --> Q{hashed がある?}
 *   Q -->|ある| C[bcrypt.compare] --> R[一致すれば true]
 *   Q -->|ない| D[bcrypt.hash<br/>応答時間をそろえるだけ] --> F[false]
 * ```
 *
 * @param input.plain - 照合する平文のパスワード（今のパスワード。NewPassword は型で渡せない）
 * @param input.hashed - 保存済みの bcrypt ハッシュ。ユーザーが見つからなければ undefined
 * @returns 一致すれば true、一致しない・hashed がなければ false を返す Effect（失敗しない）
 */
export function readPasswordVerification(input: z.infer<typeof ReadPasswordVerificationInput>) {
  const { plain, hashed } = input
  if (hashed === undefined) {
    // 応答時間をそろえるためだけのハッシュ化。結果は使わず、必ず false を返す。
    return Effect.promise(async () => {
      await bcrypt.hash(plain, BCRYPT_ROUNDS)
      return false
    })
  }
  return Effect.promise(() => bcrypt.compare(plain, hashed))
}

const ReadUserByUsernameInput = z
  .object({
    username: z
      .string()
      .meta({ description: 'ログインに使うユーザー名（アプリ内で一意）。', example: 'alice' }),
  })
  .readonly()
  .meta({ description: 'ユーザー名でユーザーを読み込む入力', example: { username: 'alice' } })

/**
 * ユーザー名で users を 1 行読む。他人のプロフィール表示などの一般的な読み込み用。
 * ユーザー名は大文字・小文字を区別せずに探す（`/profile/ALICE` でも alice が開く）。
 * 小文字にしたユーザー名の列（usernameKey。一意インデックスあり）で探す。
 *
 * **⚠️ セキュリティ**: 戻り値はそのまま他人向けのレスポンスに出うるので、password と email は
 * select しない。ログインの照合には readAuthUserByUsername を使う。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, username, fullName, profileImg, coverImg, bio, link, createdAt
 * FROM users
 * WHERE usernameKey = ?   -- 小文字にしたユーザー名
 * ```
 *
 * @param input.username - 探すユーザー名
 * @returns users の行（id / username / fullName / profileImg / coverImg / bio / link / createdAt）を
 *   返す Effect。見つからなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readUserByUsername(input: z.infer<typeof ReadUserByUsernameInput>) {
  const { username } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: users.id,
          username: users.username,
          fullName: users.fullName,
          profileImg: users.profileImg,
          coverImg: users.coverImg,
          bio: users.bio,
          link: users.link,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.usernameKey, username.toLowerCase()))
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadAuthUserByUsernameInput = z
  .object({
    username: z
      .string()
      .meta({ description: 'ログインに使うユーザー名（アプリ内で一意）。', example: 'alice' }),
  })
  .readonly()
  .meta({
    description: '認証用にユーザー名でユーザーを読み込む入力',
    example: { username: 'alice' },
  })

/**
 * ログインの照合のために、ユーザー名で users を 1 行読む。password を読むのはユーザー名経由ではここだけ。
 * ユーザー名は大文字・小文字を区別せずに探す（Alice と入力しても alice でログインできる）。
 *
 * **⚠️ セキュリティ**: 戻り値に password が入る。照合にだけ使い、レスポンスには入れない。
 * 一般的な読み込みには readUserByUsername を使う。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string password "ハッシュ化済みパスワード"
 *     datetime totpEnabledAt "2 段階認証を有効にした日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, password, totpEnabledAt
 * FROM users
 * WHERE usernameKey = ?   -- 小文字にしたユーザー名
 * ```
 *
 * @param input.username - ログインフォームに入力されたユーザー名
 * @returns users の行（id / password / totpEnabledAt）を返す Effect。見つからなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readAuthUserByUsername(input: z.infer<typeof ReadAuthUserByUsernameInput>) {
  const { username } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: users.id,
          password: users.password,
          totpEnabledAt: users.totpEnabledAt,
        })
        .from(users)
        .where(eq(users.usernameKey, username.toLowerCase()))
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadUserByIdInput = z
  .object({
    id: z.string().meta({
      description: '対象のユーザー ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'ID でユーザーを読み込む入力',
    example: { id: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ID で users を 1 行読む。本人向けの読み込み用（`GET /auth/me`、プロフィール更新）。
 *
 * **⚠️ セキュリティ**: email を含むので本人宛てのレスポンスにだけ使う。password は select しない。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, username, fullName, email, profileImg, coverImg, bio, link
 * FROM users
 * WHERE id = ?
 * ```
 *
 * @param input.id - 読むユーザーの ID（ログイン中のユーザー）
 * @returns users の行（id / username / fullName / email / profileImg / coverImg / bio / link）を返す Effect。
 *   見つからなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readUserById(input: z.infer<typeof ReadUserByIdInput>) {
  const { id } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: users.id,
          username: users.username,
          fullName: users.fullName,
          email: users.email,
          profileImg: users.profileImg,
          coverImg: users.coverImg,
          bio: users.bio,
          link: users.link,
        })
        .from(users)
        .where(eq(users.id, id))
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadPasswordHashByIdInput = z
  .object({
    id: z.string().meta({
      description: 'パスワードハッシュを読むユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'ID でパスワードハッシュを読み込む入力',
    example: { id: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ID で users の password（bcrypt ハッシュ）だけを読む。パスワード変更やアカウント削除で、
 * 今のパスワードを照合するのに使う。
 *
 * **⚠️ セキュリティ**: ID 経由で password を読むのはここだけ。照合にだけ使い、レスポンスには入れない。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT password FROM users WHERE id = ?
 * ```
 *
 * @param input.id - 照合するユーザーの ID（ログイン中のユーザー）
 * @returns `{ password }` を返す Effect。見つからなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readPasswordHashById(input: z.infer<typeof ReadPasswordHashByIdInput>) {
  const { id } = input
  return Effect.tryPromise({
    try: () => db.select({ password: users.password }).from(users).where(eq(users.id, id)).get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadConflictingUserInput = z
  .object({
    username: z
      .string()
      .meta({ description: 'ログインに使うユーザー名（アプリ内で一意）。', example: 'alice' }),
    email: z.email().meta({
      description: 'メールアドレス（アプリ内で一意）。',
      example: 'alice@example.com',
    }),
  })
  .readonly()
  .meta({
    description: '重複するユーザーを読み込む入力',
    example: { username: 'alice', email: 'alice@example.com' },
  })

/**
 * 新規登録の前に、同じユーザー名またはメールアドレスのユーザーがいるかを確かめる。
 * どちらかが一致すれば衝突（→ usecase が 409 にする）。
 *
 * **⚠️ セキュリティ**: 存在確認なので id だけを select する。email は WHERE で使うだけで返さない。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * ユーザー名は大文字・小文字を区別せずに比べる（alice がいれば Alice は登録できない）。
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id FROM users WHERE (usernameKey = ? OR email = ?)   -- usernameKey は小文字にしたユーザー名
 * ```
 *
 * @param input.username - 登録しようとしているユーザー名
 * @param input.email - 登録しようとしているメールアドレス
 * @returns 衝突した既存ユーザーの `{ id }` を返す Effect。衝突がなければ undefined
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readConflictingUser(input: z.infer<typeof ReadConflictingUserInput>) {
  const { username, email } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({ id: users.id })
        .from(users)
        .where(or(eq(users.usernameKey, username.toLowerCase()), eq(users.email, email)))
        .get(),
    // drizzle の例外は message にパラメータ（メールアドレス）を含むので、D1 の元の例外だけを残す（handler がログに出す）
    catch: (cause) =>
      new DatabaseError({ cause: cause instanceof DrizzleQueryError ? cause.cause : cause }),
  })
}

const CreateUserInput = z
  .object({
    username: z
      .string()
      .meta({ description: 'ログインに使うユーザー名（アプリ内で一意）。', example: 'alice' }),
    fullName: z.string().meta({
      description: '表示名。ユーザー名の代わりに表示される。',
      example: 'Alice',
    }),
    email: z.email().meta({
      description: 'メールアドレス（アプリ内で一意）。',
      example: 'alice@example.com',
    }),
    password: z.string().meta({
      description: 'ハッシュ化済みのパスワード（usecase で bcrypt 済み）。',
      example: '$2b$10$K8HcQ0m1Vb2Wd3Xe4Yf5Zu',
    }),
  })
  .readonly()
  .meta({
    description: 'ユーザーを作成する入力',
    example: {
      username: 'alice',
      fullName: 'Alice',
      email: 'alice@example.com',
      password: '$2b$10$K8HcQ0m1Vb2Wd3Xe4Yf5Zu',
    },
  })

/**
 * users に新しいユーザーを 1 行挿入する。
 *
 * id は cuid2 で自動発行し、profileImg / coverImg は null、bio / link は空文字で始まる。
 * usernameKey（小文字にしたユーザー名）/ email の一意制約に当たったときは、何も挿入せず undefined を返す（ON CONFLICT DO NOTHING）。
 * 重い bcrypt を無駄にしないよう、呼び出し側は先に readConflictingUser で確かめておく。
 *
 * **⚠️ セキュリティ**: password は RETURNING に含めない。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     string username "ユーザー名（登録したときの表記）"
 *     string usernameKey UK "小文字にしたユーザー名（一意・検索用）"
 *     string fullName "表示名"
 *     string email UK "メールアドレス"
 *     string password "ハッシュ化済みパスワード"
 *     string profileImg "プロフィール画像キー（未設定なら null）"
 *     string coverImg "カバー画像キー（未設定なら null）"
 *     string bio "自己紹介"
 *     string link "外部リンク URL"
 *     datetime createdAt "作成日時"
 *     datetime updatedAt "更新日時"
 *   }
 * ```
 *
 * 発行される SQL（id は JS 側の $defaultFn(cuid2)、createdAt / updatedAt は JS 側の現在時刻、
 * bio / link は既定値の空文字を `?` でバインドする。profileImg / coverImg は渡さないので NULL）:
 *
 * ```sql
 * INSERT INTO users (id, username, usernameKey, fullName, email, password, profileImg, coverImg, bio, link, createdAt, updatedAt)
 * VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?)
 * ON CONFLICT DO NOTHING
 * RETURNING id
 * ```
 *
 * @param input.username - ユーザー名（一意）
 * @param input.fullName - 表示名
 * @param input.email - メールアドレス（一意）
 * @param input.password - bcrypt でハッシュ化済みのパスワード（createPasswordHash の結果）
 * @returns 挿入した行の `{ id }` を返す Effect。
 *   username / email が既に使われていて一意制約に当たったときは、何も挿入せず undefined を返す
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function createUser(input: z.infer<typeof CreateUserInput>) {
  return Effect.tryPromise({
    try: () =>
      db
        .insert(users)
        .values({ ...input, usernameKey: input.username.toLowerCase() })
        .onConflictDoNothing()
        .returning({ id: users.id })
        .get(),
    // drizzle の例外は message にパラメータ（メールアドレス・パスワードのハッシュ）を含むので、
    // D1 の元の例外だけを残す（handler がログに出す）
    catch: (cause) =>
      new DatabaseError({ cause: cause instanceof DrizzleQueryError ? cause.cause : cause }),
  })
}
