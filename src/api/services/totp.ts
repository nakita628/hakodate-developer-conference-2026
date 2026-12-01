import { and, eq, isNotNull, isNull, lt, or, sql } from 'drizzle-orm'
import { Effect } from 'effect'
import { Secret, TOTP } from 'otpauth'
import * as z from 'zod'

import { TOTP_ISSUER, TOTP_LOCK_SEC, TOTP_MAX_FAILURES } from '@/api/constants'
import { DatabaseError } from '@/api/errors'
import { db } from '@/api/infra'
import { env } from '@/data'
import { recoveryCodes, users } from '@/db'

const CreateTotpSecretInput = z
  .object({
    username: z.string().meta({
      description: '認証アプリに表示する名前（otpauth:// の label）。',
      example: 'alice',
    }),
  })
  .readonly()
  .meta({ description: 'TOTP の秘密の値を作る入力', example: { username: 'alice' } })

/**
 * TOTP の秘密の値（20 バイトの乱数、base32）と、認証アプリに読み取らせる URI（otpauth://）を作る。
 * D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * ```mermaid
 * flowchart LR
 *   R[乱数 20 バイト] --> B[base32 の秘密の値] --> U[otpauth://totp/issuer:username?secret=…<br/>SHA1 / 6 桁 / 30 秒]
 * ```
 *
 * @param input.username - 認証アプリに表示する名前
 * @returns `{ secret, uri }` を返す Effect（失敗しない）
 */
export function createTotpSecret(input: z.infer<typeof CreateTotpSecretInput>) {
  const { username } = input
  return Effect.sync(() => {
    const totp = new TOTP({
      issuer: TOTP_ISSUER,
      label: username,
      secret: new Secret({ size: 20 }),
    })
    return { secret: totp.secret.base32, uri: totp.toString() } as const
  })
}

const CreateEncryptedSecretInput = z
  .object({
    plain: z
      .string()
      .meta({ description: '暗号化する TOTP の秘密の値（base32）。', example: 'JBSWY3DPEHPK3PXP' }),
  })
  .readonly()
  .meta({ description: 'TOTP の秘密の値を暗号化する入力', example: { plain: 'JBSWY3DPEHPK3PXP' } })

/**
 * TOTP の秘密の値を、TOTP_ENCRYPTION_KEY で暗号化する（AES-256-GCM）。DB が漏れても、鍵がなければ
 * 秘密の値は読めない。D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * 鍵が正しければ失敗しないので、名前を付けずに Effect.promise で包む（失敗したら設定ミスとして app.onError が 500 を返す）。
 *
 * ```mermaid
 * flowchart LR
 *   P[秘密の値] --> E[AES-256-GCM<br/>乱数の IV 12 バイト] --> B[base64（IV + 暗号文）]
 * ```
 *
 * @param input.plain - 暗号化する TOTP の秘密の値
 * @returns base64 にした IV と暗号文を返す Effect
 */
export function createEncryptedSecret(input: z.infer<typeof CreateEncryptedSecretInput>) {
  const { plain } = input
  return Effect.promise(async () => {
    const key = await crypto.subtle.importKey(
      'raw',
      Uint8Array.from(atob(env.TOTP_ENCRYPTION_KEY), (char) => char.charCodeAt(0)),
      'AES-GCM',
      false,
      ['encrypt'],
    )
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(plain),
    )
    const bytes = new Uint8Array([...iv, ...new Uint8Array(encrypted)])
    return btoa(String.fromCharCode(...bytes))
  })
}

const ReadDecryptedSecretInput = z
  .object({
    encrypted: z.string().meta({
      description: 'createEncryptedSecret で暗号化した値（base64）。',
      example: 'q5FvZ0m3Yt1sL8kN2pR7wX4cB6dE9gH0jK1lM2nO3pQ=',
    }),
  })
  .readonly()
  .meta({
    description: 'TOTP の秘密の値を復号する入力',
    example: { encrypted: 'q5FvZ0m3Yt1sL8kN2pR7wX4cB6dE9gH0jK1lM2nO3pQ=' },
  })

/**
 * createEncryptedSecret で暗号化した TOTP の秘密の値を復号する。D1 には触れないので、ER 図・SQL の代わりに
 * 処理の流れを図にする。鍵と値が正しければ失敗しないので、Effect.promise で包む（失敗は 500）。
 *
 * ```mermaid
 * flowchart LR
 *   B[base64] --> S[先頭 12 バイトの IV と暗号文に分ける] --> D[AES-256-GCM で復号] --> P[秘密の値]
 * ```
 *
 * @param input.encrypted - 暗号化した値（base64）
 * @returns 秘密の値（base32）を返す Effect
 */
export function readDecryptedSecret(input: z.infer<typeof ReadDecryptedSecretInput>) {
  const { encrypted } = input
  return Effect.promise(async () => {
    const key = await crypto.subtle.importKey(
      'raw',
      Uint8Array.from(atob(env.TOTP_ENCRYPTION_KEY), (char) => char.charCodeAt(0)),
      'AES-GCM',
      false,
      ['decrypt'],
    )
    const bytes = Uint8Array.from(atob(encrypted), (char) => char.charCodeAt(0))
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.subarray(0, 12) },
      key,
      bytes.subarray(12),
    )
    return new TextDecoder().decode(decrypted)
  })
}

const CreateRecoveryCodeValuesInput = z
  .object({
    count: z.number().meta({ description: '作るリカバリーコードの数。', example: 10 }),
  })
  .readonly()
  .meta({ description: 'リカバリーコードを作る入力', example: { count: 10 } })

/**
 * リカバリーコード（XXXX-XXXX-XXXX-XXXX の形、base32 の 16 文字 = 80 ビットの乱数）と、保存する SHA-256 を作る。
 * 80 ビットあれば、DB が漏れても SHA-256 から元のコードを総当たりで割り出すことは現実的にできない。
 * D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * ```mermaid
 * flowchart LR
 *   R[乱数 10 バイト × count] --> C[base32 の 16 文字を XXXX-XXXX-XXXX-XXXX に] --> H[SHA-256（16 進）]
 * ```
 *
 * @param input.count - 作るリカバリーコードの数
 * @returns `{ code, hash }` の配列を返す Effect（code は利用者に 1 回だけ見せる。保存するのは hash だけ）
 */
export function createRecoveryCodeValues(input: z.infer<typeof CreateRecoveryCodeValuesInput>) {
  const { count } = input
  return Effect.promise(() =>
    Promise.all(
      Array.from({ length: count }, async () => {
        const raw = new Secret({ size: 10 }).base32
        const code = [0, 4, 8, 12].map((start) => raw.slice(start, start + 4)).join('-')
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
        const hash = Array.from(new Uint8Array(digest), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('')
        return { code, hash } as const
      }),
    ),
  )
}

const ReadRecoveryCodeHashInput = z
  .object({
    code: z.string().meta({
      description: '入力されたリカバリーコード（大文字・小文字やハイフンの有無は問わない）。',
      example: 'abcd-efgh-ijkl-mnop',
    }),
  })
  .readonly()
  .meta({
    description: 'リカバリーコードのハッシュを求める入力',
    example: { code: 'abcd-efgh-ijkl-mnop' },
  })

/**
 * 入力されたリカバリーコードを XXXX-XXXX-XXXX-XXXX の形にそろえ、SHA-256（16 進）を求める。
 * D1 には触れないので、ER 図・SQL の代わりに処理の流れを図にする。
 *
 * ```mermaid
 * flowchart LR
 *   C[code] --> N[大文字にしてハイフンを除き、XXXX-XXXX-XXXX-XXXX に] --> H[SHA-256（16 進）]
 * ```
 *
 * @param input.code - 入力されたリカバリーコード
 * @returns SHA-256（16 進）を返す Effect
 */
export function readRecoveryCodeHash(input: z.infer<typeof ReadRecoveryCodeHashInput>) {
  const raw = input.code.toUpperCase().replaceAll('-', '')
  const code = [0, 4, 8, 12].map((start) => raw.slice(start, start + 4)).join('-')
  return Effect.promise(async () => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  })
}

const ReadUserTotpInput = z
  .object({
    userId: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
  })
  .readonly()
  .meta({
    description: '2 段階認証の状態を読む入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

/**
 * ユーザーの 2 段階認証の状態を読む。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     string totpSecret "暗号化した TOTP の秘密の値"
 *     datetime totpEnabledAt "2 段階認証を有効にした日時"
 *     int totpLastCounter "最後に受け付けたコードの番号"
 *     datetime totpLockedUntil "6 桁のコードを受け付けない期限"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT username, totpSecret, totpEnabledAt, totpLastCounter, totpLockedUntil FROM users WHERE id = ?
 * ```
 *
 * @param input.userId - ユーザー ID
 * @returns `{ username, totpSecret, totpEnabledAt, totpLastCounter, totpLockedUntil }` を返す Effect（ユーザーがいなければ undefined）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readUserTotp(input: z.infer<typeof ReadUserTotpInput>) {
  const { userId } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          username: users.username,
          totpSecret: users.totpSecret,
          totpEnabledAt: users.totpEnabledAt,
          totpLastCounter: users.totpLastCounter,
          totpLockedUntil: users.totpLockedUntil,
        })
        .from(users)
        .where(eq(users.id, userId))
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const UpdateUserTotpSecretInput = z
  .object({
    userId: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    totpSecret: z.string().meta({
      description: '暗号化した TOTP の秘密の値。',
      example: 'q5FvZ0m3Yt1sL8kN2pR7wX4cB6dE9gH0jK1lM2nO3pQ=',
    }),
  })
  .readonly()
  .meta({
    description: '設定の途中の TOTP の秘密の値を保存する入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      totpSecret: 'q5FvZ0m3Yt1sL8kN2pR7wX4cB6dE9gH0jK1lM2nO3pQ=',
    },
  })

/**
 * 設定の途中の TOTP の秘密の値を保存する。まだ有効にしていないユーザーだけを書き換える（有効にしたあとに、
 * 設定をやり直して秘密の値を差し替えることはできない）。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     string totpSecret "暗号化した TOTP の秘密の値"
 *     datetime totpEnabledAt "2 段階認証を有効にした日時"
 *     int totpLastCounter "最後に受け付けたコードの番号"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * UPDATE users SET totpSecret = ?, totpLastCounter = NULL WHERE id = ? AND totpEnabledAt IS NULL RETURNING id
 * ```
 *
 * @param input.userId - ユーザー ID
 * @param input.totpSecret - 暗号化した TOTP の秘密の値
 * @returns 書き換えた行の `{ id }` を返す Effect（すでに有効なら undefined）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function updateUserTotpSecret(input: z.infer<typeof UpdateUserTotpSecretInput>) {
  const { userId, totpSecret } = input
  return Effect.tryPromise({
    try: () =>
      db
        .update(users)
        .set({ totpSecret, totpLastCounter: null })
        .where(and(eq(users.id, userId), isNull(users.totpEnabledAt)))
        .returning({ id: users.id })
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const UpdateUserTotpCounterInput = z
  .object({
    userId: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    secret: z
      .string()
      .meta({ description: 'TOTP の秘密の値（base32）。', example: 'JBSWY3DPEHPK3PXP' }),
    code: z.string().meta({ description: '入力された 6 桁のコード。', example: '123456' }),
    afterCounter: z.number().nullable().meta({
      description:
        '最後に受け付けたコードの番号。これ以下の番号のコードは受け付けない（再利用の防止）。',
      example: 59012345,
    }),
    enabledAt: z.date().nullable().meta({
      description: '有効にする日時（設定の最後に有効にするときだけ。それ以外は null）。',
      example: '2026-01-15T09:30:00.000Z',
    }),
  })
  .readonly()
  .meta({
    description: '6 桁のコードを確かめて、受け付けた番号を記録する入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      secret: 'JBSWY3DPEHPK3PXP',
      code: '123456',
      afterCounter: null,
      enabledAt: null,
    },
  })

/**
 * 6 桁のコードを確かめ、合っていればそのコードの番号（30 秒ごとの区切り）を記録して、続けて間違えた回数を
 * 0 に戻す（設定の最後なら、あわせて有効にする）。コードが違う・同じコードが先に使われていたときは、何も書かない。
 *
 * - 前後 1 つ（± 30 秒）の時計のずれは許す。afterCounter 以下の番号のコードは、同じコードの再利用として受け付けない。
 * - 記録済みの番号より大きいときだけ書き換えるので、同じコードを同時に 2 回送られても、通るのは 1 回だけ。
 * - 有効にするのは、まだ有効でないユーザーだけ。有効にする前に出した 2 段階目待ちのトークン（setup）で、
 *   あとから有効にし直す（リカバリーコードを作り直す）ことはできない。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     datetime totpEnabledAt "2 段階認証を有効にした日時"
 *     int totpLastCounter "最後に受け付けたコードの番号"
 *     int totpFailedCount "続けて間違えた回数"
 *   }
 * ```
 *
 * 発行される SQL（コードが合っているときだけ。enabledAt があるときだけ totpEnabledAt も書き、条件が IS NULL になる）:
 *
 * ```sql
 * UPDATE users SET totpLastCounter = ?, totpFailedCount = 0 [, totpEnabledAt = ?]
 * WHERE id = ? AND (totpLastCounter IS NULL OR totpLastCounter < ?) AND totpEnabledAt IS [NOT] NULL RETURNING id
 * ```
 *
 * @param input.userId - ユーザー ID
 * @param input.secret - TOTP の秘密の値（base32）
 * @param input.code - 入力された 6 桁のコード
 * @param input.afterCounter - 最後に受け付けたコードの番号（なければ null）
 * @param input.enabledAt - 有効にする日時（設定の最後だけ）
 * @returns 書き換えた行の `{ id }` を返す Effect（コードが違う・同じコードが先に使われていた・すでに有効だったら undefined）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function updateUserTotpCounter(input: z.infer<typeof UpdateUserTotpCounterInput>) {
  const { userId, secret, code, afterCounter, enabledAt } = input
  return Effect.gen(function* () {
    const totp = new TOTP({ issuer: TOTP_ISSUER, secret: Secret.fromBase32(secret) })
    const now = Date.now()
    const delta = totp.validate({ token: code, timestamp: now, window: 1, afterCounter })
    if (delta === null) return undefined
    const counter = totp.counter({ timestamp: now }) + delta
    return yield* Effect.tryPromise({
      try: () =>
        db
          .update(users)
          .set(
            enabledAt === null
              ? { totpLastCounter: counter, totpFailedCount: 0 }
              : { totpLastCounter: counter, totpFailedCount: 0, totpEnabledAt: enabledAt },
          )
          .where(
            and(
              eq(users.id, userId),
              or(isNull(users.totpLastCounter), lt(users.totpLastCounter, counter)),
              enabledAt === null ? isNotNull(users.totpEnabledAt) : isNull(users.totpEnabledAt),
            ),
          )
          .returning({ id: users.id })
          .get(),
      catch: (cause) => new DatabaseError({ cause }),
    })
  })
}

const UpdateUserTotpFailureInput = z
  .object({
    userId: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    now: z.date().meta({ description: '今の日時。', example: '2026-01-15T09:30:00.000Z' }),
  })
  .readonly()
  .meta({
    description: '6 桁のコードを間違えたことを記録する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', now: '2026-01-15T09:30:00.000Z' },
  })

/**
 * 6 桁のコードを間違えたことを記録する。続けて 5 回間違えたら、回数を 0 に戻して 15 分のあいだ 6 桁のコードを
 * 受け付けなくする（6 桁は 100 万通りしかないので、回数の制限だけでは、日数をかけた総当たりで当たる）。
 *
 * 回数は SQL の中で足す。読んでから書くと、同時に届いた失敗が 1 回にしか数えられない。
 *
 * ```mermaid
 * erDiagram
 *   users {
 *     string id PK "ユーザー ID"
 *     int totpFailedCount "続けて間違えた回数"
 *     datetime totpLockedUntil "6 桁のコードを受け付けない期限"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * UPDATE users SET
 *   totpFailedCount = CASE WHEN totpFailedCount + 1 >= 5 THEN 0 ELSE totpFailedCount + 1 END,
 *   totpLockedUntil = CASE WHEN totpFailedCount + 1 >= 5 THEN ? ELSE totpLockedUntil END
 * WHERE id = ?
 * ```
 *
 * @param input.userId - ユーザー ID
 * @param input.now - 今の日時
 * @returns D1 の実行結果を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function updateUserTotpFailure(input: z.infer<typeof UpdateUserTotpFailureInput>) {
  const { userId, now } = input
  const lockedUntil = new Date(now.getTime() + TOTP_LOCK_SEC * 1000)
  return Effect.tryPromise({
    try: () =>
      db
        .update(users)
        .set({
          totpFailedCount: sql`CASE WHEN ${users.totpFailedCount} + 1 >= ${TOTP_MAX_FAILURES} THEN 0 ELSE ${users.totpFailedCount} + 1 END`,
          totpLockedUntil: sql`CASE WHEN ${users.totpFailedCount} + 1 >= ${TOTP_MAX_FAILURES} THEN ${sql.param(lockedUntil, users.totpLockedUntil)} ELSE ${users.totpLockedUntil} END`,
        })
        .where(eq(users.id, userId)),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const CreateRecoveryCodesInput = z
  .object({
    userId: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    hashes: z
      .array(z.string().meta({ description: 'コードの SHA-256。', example: '9f86d081884c7d65' }))
      .readonly()
      .meta({ description: '保存するリカバリーコードの SHA-256' }),
    now: z.date().meta({ description: '作った日時。', example: '2026-01-15T09:30:00.000Z' }),
  })
  .readonly()
  .meta({
    description: 'リカバリーコードを保存する入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      hashes: ['9f86d081884c7d65'],
      now: '2026-01-15T09:30:00.000Z',
    },
  })

/**
 * リカバリーコード（の SHA-256）をまとめて保存する。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ recovery_codes : "userId"
 *   recovery_codes {
 *     string id PK "リカバリーコード ID"
 *     string userId FK "ユーザー（users.id）"
 *     string codeHash UK "コードの SHA-256"
 *     datetime createdAt "作った日時"
 *     datetime usedAt "使った日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * INSERT INTO recovery_codes (id, userId, codeHash, createdAt) VALUES (?, ?, ?, ?), ...
 * ```
 *
 * @param input.userId - ユーザー ID
 * @param input.hashes - 保存するリカバリーコードの SHA-256
 * @param input.now - 作った日時
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function createRecoveryCodes(input: z.infer<typeof CreateRecoveryCodesInput>) {
  const { userId, hashes, now } = input
  return Effect.tryPromise({
    try: () =>
      db
        .insert(recoveryCodes)
        .values(hashes.map((codeHash) => ({ userId, codeHash, createdAt: now }) as const)),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const UpdateRecoveryCodesInput = z
  .object({
    userId: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    hashes: z
      .array(z.string().meta({ example: '9f86d081884c7d65' }))
      .readonly()
      .meta({ description: '新しいリカバリーコードの SHA-256' }),
    now: z.date().meta({ description: '作った日時。', example: '2026-01-15T09:30:00.000Z' }),
  })
  .readonly()
  .meta({
    description: 'リカバリーコードを作り直す入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      hashes: ['9f86d081884c7d65'],
      now: '2026-01-15T09:30:00.000Z',
    },
  })

/**
 * リカバリーコードを作り直す。まだ使っていないコードを消し、新しいコードを保存する。
 * 使ったコードの行（使った日時）は記録として残す。2 つの SQL は 1 つのバッチでまとめてコミットされるので、
 * 古いコードだけが消えて新しいコードがない、という状態にはならない。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ recovery_codes : "userId"
 *   recovery_codes {
 *     string id PK "リカバリーコード ID"
 *     string userId FK "ユーザー（users.id）"
 *     string codeHash UK "コードの SHA-256"
 *     datetime createdAt "作った日時"
 *     datetime usedAt "使った日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * DELETE FROM recovery_codes WHERE userId = ? AND usedAt IS NULL;
 * INSERT INTO recovery_codes (id, userId, codeHash, createdAt) VALUES (?, ?, ?, ?), ...
 * ```
 *
 * @param input.userId - ユーザー ID
 * @param input.hashes - 新しいリカバリーコードの SHA-256
 * @param input.now - 作った日時
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function updateRecoveryCodes(input: z.infer<typeof UpdateRecoveryCodesInput>) {
  const { userId, hashes, now } = input
  return Effect.tryPromise({
    try: () =>
      db.batch([
        db
          .delete(recoveryCodes)
          .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt))),
        db
          .insert(recoveryCodes)
          .values(hashes.map((codeHash) => ({ userId, codeHash, createdAt: now }) as const)),
      ]),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const UpdateRecoveryCodeUsedInput = z
  .object({
    userId: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    codeHash: z
      .string()
      .meta({ description: '入力されたコードの SHA-256。', example: '9f86d081884c7d65' }),
    now: z.date().meta({ description: '使った日時。', example: '2026-01-15T09:30:00.000Z' }),
  })
  .readonly()
  .meta({
    description: 'リカバリーコードを使ったことにする入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      codeHash: '9f86d081884c7d65',
      now: '2026-01-15T09:30:00.000Z',
    },
  })

/**
 * まだ使っていないリカバリーコードを、使ったことにする（行は消さず、使った日時を書く）。
 * 使用済みのコードや、別のユーザーのコードは書き換わらない。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ recovery_codes : "userId"
 *   recovery_codes {
 *     string id PK "リカバリーコード ID"
 *     string userId FK "ユーザー（users.id）"
 *     string codeHash UK "コードの SHA-256"
 *     datetime createdAt "作った日時"
 *     datetime usedAt "使った日時"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * UPDATE recovery_codes SET usedAt = ? WHERE userId = ? AND codeHash = ? AND usedAt IS NULL RETURNING id
 * ```
 *
 * @param input.userId - ユーザー ID
 * @param input.codeHash - 入力されたコードの SHA-256
 * @param input.now - 使った日時
 * @returns 書き換えた行の `{ id }` を返す Effect（使えるコードでなければ undefined）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function updateRecoveryCodeUsed(input: z.infer<typeof UpdateRecoveryCodeUsedInput>) {
  const { userId, codeHash, now } = input
  return Effect.tryPromise({
    try: () =>
      db
        .update(recoveryCodes)
        .set({ usedAt: now })
        .where(
          and(
            eq(recoveryCodes.userId, userId),
            eq(recoveryCodes.codeHash, codeHash),
            isNull(recoveryCodes.usedAt),
          ),
        )
        .returning({ id: recoveryCodes.id })
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}
