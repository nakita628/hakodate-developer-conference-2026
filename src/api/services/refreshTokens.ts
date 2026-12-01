import { and, desc, eq, gt, inArray, isNull } from 'drizzle-orm'
import { Effect } from 'effect'
import * as z from 'zod'

import { DatabaseError } from '@/api/errors'
import { db } from '@/api/infra'
import { refreshTokens } from '@/db'

const CreateRefreshTokenInput = z
  .object({
    id: z.string().meta({
      description: '端末の系列 ID（usecase が発行する）。',
      example: 'rf9a2b3c4d5e6f7g8h9i0j1k',
    }),
    userId: z.string().meta({
      description: 'ログインしたユーザーの ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    currentJti: z.string().meta({
      description: '最初のリフレッシュトークンの jti。',
      example: 'jt9a2b3c4d5e6f7g8h9i0j1k',
    }),
    now: z.date().meta({ description: 'ログインした日時。', example: '2026-01-15T09:30:00.000Z' }),
    expiresAt: z.date().meta({ description: '有効期限。', example: '2026-02-14T09:30:00.000Z' }),
    absoluteExpiresAt: z.date().meta({
      description: 'ログインからの有効期限の上限。',
      example: '2026-04-15T09:30:00.000Z',
    }),
    ip: z
      .string()
      .nullable()
      .meta({ description: 'ログインした IP アドレス。', example: '203.0.113.1' }),
    userAgent: z
      .string()
      .nullable()
      .meta({ description: 'ログインしたブラウザ。', example: 'Mozilla/5.0' }),
  })
  .readonly()
  .meta({
    description: 'ログインした端末の系列を作る入力',
    example: {
      id: 'rf9a2b3c4d5e6f7g8h9i0j1k',
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      currentJti: 'jt9a2b3c4d5e6f7g8h9i0j1k',
      now: '2026-01-15T09:30:00.000Z',
      expiresAt: '2026-02-14T09:30:00.000Z',
      absoluteExpiresAt: '2026-04-15T09:30:00.000Z',
      ip: '203.0.113.1',
      userAgent: 'Mozilla/5.0',
    },
  })

/**
 * ログインした端末の系列を 1 行作る。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ refresh_tokens : "userId"
 *   refresh_tokens {
 *     string id PK "端末の系列 ID（fam）"
 *     string userId FK "ユーザー（users.id）"
 *     string currentJti "今有効な jti"
 *     string previousJti "1 つ前の jti"
 *     datetime rotatedAt "最後に jti を入れ替えた日時"
 *     datetime createdAt "ログインした日時"
 *     datetime lastUsedAt "最後にリフレッシュした日時"
 *     datetime expiresAt "有効期限"
 *     datetime absoluteExpiresAt "ログインからの上限"
 *     datetime revokedAt "取り消した日時"
 *     string revokedReason "取り消した理由"
 *     string ip "最後に使った IP"
 *     string userAgent "最後に使ったブラウザ"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * INSERT INTO refresh_tokens (id, userId, currentJti, createdAt, lastUsedAt, expiresAt, absoluteExpiresAt, ip, userAgent)
 * VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
 * ```
 *
 * @param input.id - 端末の系列 ID
 * @param input.userId - ログインしたユーザーの ID
 * @param input.currentJti - 最初のリフレッシュトークンの jti
 * @param input.now - ログインした日時
 * @param input.expiresAt - 有効期限
 * @param input.absoluteExpiresAt - ログインからの有効期限の上限
 * @param input.ip - ログインした IP アドレス
 * @param input.userAgent - ログインしたブラウザ
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function createRefreshToken(input: z.infer<typeof CreateRefreshTokenInput>) {
  const { id, userId, currentJti, now, expiresAt, absoluteExpiresAt, ip, userAgent } = input
  return Effect.tryPromise({
    try: () =>
      db.insert(refreshTokens).values({
        id,
        userId,
        currentJti,
        createdAt: now,
        lastUsedAt: now,
        expiresAt,
        absoluteExpiresAt,
        ip,
        userAgent,
      }),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadRefreshTokenInput = z
  .object({
    id: z.string().meta({ description: '端末の系列 ID。', example: 'rf9a2b3c4d5e6f7g8h9i0j1k' }),
  })
  .readonly()
  .meta({ description: '端末の系列を読む入力', example: { id: 'rf9a2b3c4d5e6f7g8h9i0j1k' } })

/**
 * 端末の系列を 1 行読む（リフレッシュのときに、トークンの jti と照らし合わせる）。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ refresh_tokens : "userId"
 *   refresh_tokens {
 *     string id PK "端末の系列 ID（fam）"
 *     string userId FK "ユーザー（users.id）"
 *     string currentJti "今有効な jti"
 *     string previousJti "1 つ前の jti"
 *     datetime rotatedAt "最後に jti を入れ替えた日時"
 *     datetime createdAt "ログインした日時"
 *     datetime lastUsedAt "最後にリフレッシュした日時"
 *     datetime expiresAt "有効期限"
 *     datetime absoluteExpiresAt "ログインからの上限"
 *     datetime revokedAt "取り消した日時"
 *     string revokedReason "取り消した理由"
 *     string ip "最後に使った IP"
 *     string userAgent "最後に使ったブラウザ"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, userId, currentJti, previousJti, rotatedAt, expiresAt, absoluteExpiresAt, revokedAt
 * FROM refresh_tokens WHERE id = ?
 * ```
 *
 * @param input.id - 端末の系列 ID
 * @returns refresh_tokens の行を返す Effect（なければ undefined）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readRefreshToken(input: z.infer<typeof ReadRefreshTokenInput>) {
  const { id } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: refreshTokens.id,
          userId: refreshTokens.userId,
          currentJti: refreshTokens.currentJti,
          previousJti: refreshTokens.previousJti,
          rotatedAt: refreshTokens.rotatedAt,
          expiresAt: refreshTokens.expiresAt,
          absoluteExpiresAt: refreshTokens.absoluteExpiresAt,
          revokedAt: refreshTokens.revokedAt,
        })
        .from(refreshTokens)
        .where(eq(refreshTokens.id, id))
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const UpdateRefreshTokenRotationInput = z
  .object({
    id: z.string().meta({ description: '端末の系列 ID。', example: 'rf9a2b3c4d5e6f7g8h9i0j1k' }),
    fromJti: z
      .string()
      .meta({ description: '入れ替える前の jti（今有効なもの）。', example: 'jt1' }),
    toJti: z.string().meta({ description: '新しい jti。', example: 'jt2' }),
    now: z.date().meta({ description: '入れ替えた日時。', example: '2026-01-15T09:30:00.000Z' }),
    expiresAt: z
      .date()
      .meta({ description: '新しい有効期限。', example: '2026-02-14T09:30:00.000Z' }),
    ip: z.string().nullable().meta({ description: '使った IP アドレス。', example: '203.0.113.1' }),
    userAgent: z
      .string()
      .nullable()
      .meta({ description: '使ったブラウザ。', example: 'Mozilla/5.0' }),
  })
  .readonly()
  .meta({
    description: 'リフレッシュトークンの jti を入れ替える入力',
    example: {
      id: 'rf9a2b3c4d5e6f7g8h9i0j1k',
      fromJti: 'jt1',
      toJti: 'jt2',
      now: '2026-01-15T09:30:00.000Z',
      expiresAt: '2026-02-14T09:30:00.000Z',
      ip: '203.0.113.1',
      userAgent: 'Mozilla/5.0',
    },
  })

/**
 * リフレッシュトークンの jti を新しくする（ローテーション）。今の jti が fromJti で、取り消されていない行だけを
 * 書き換えるので、同時に 2 つのリクエストが入れ替えようとしても、書き換わるのは 1 つだけ。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ refresh_tokens : "userId"
 *   refresh_tokens {
 *     string id PK "端末の系列 ID（fam）"
 *     string userId FK "ユーザー（users.id）"
 *     string currentJti "今有効な jti"
 *     string previousJti "1 つ前の jti"
 *     datetime rotatedAt "最後に jti を入れ替えた日時"
 *     datetime createdAt "ログインした日時"
 *     datetime lastUsedAt "最後にリフレッシュした日時"
 *     datetime expiresAt "有効期限"
 *     datetime absoluteExpiresAt "ログインからの上限"
 *     datetime revokedAt "取り消した日時"
 *     string revokedReason "取り消した理由"
 *     string ip "最後に使った IP"
 *     string userAgent "最後に使ったブラウザ"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * UPDATE refresh_tokens
 * SET previousJti = currentJti, currentJti = ?, rotatedAt = ?, lastUsedAt = ?, expiresAt = ?, ip = ?, userAgent = ?
 * WHERE id = ? AND currentJti = ? AND revokedAt IS NULL
 * RETURNING id
 * ```
 *
 * @param input.id - 端末の系列 ID
 * @param input.fromJti - 入れ替える前の jti
 * @param input.toJti - 新しい jti
 * @param input.now - 入れ替えた日時
 * @param input.expiresAt - 新しい有効期限
 * @param input.ip - 使った IP アドレス
 * @param input.userAgent - 使ったブラウザ
 * @returns 書き換えた行の `{ id }` を返す Effect（ほかのリクエストが先に入れ替えていたら undefined）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function updateRefreshTokenRotation(input: z.infer<typeof UpdateRefreshTokenRotationInput>) {
  const { id, fromJti, toJti, now, expiresAt, ip, userAgent } = input
  return Effect.tryPromise({
    try: () =>
      db
        .update(refreshTokens)
        .set({
          previousJti: fromJti,
          currentJti: toJti,
          rotatedAt: now,
          lastUsedAt: now,
          expiresAt,
          ip,
          userAgent,
        })
        .where(
          and(
            eq(refreshTokens.id, id),
            eq(refreshTokens.currentJti, fromJti),
            isNull(refreshTokens.revokedAt),
          ),
        )
        .returning({ id: refreshTokens.id })
        .get(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const ReadActiveRefreshTokensInput = z
  .object({
    userId: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    now: z.date().meta({ description: '今の日時。', example: '2026-01-15T09:30:00.000Z' }),
  })
  .readonly()
  .meta({
    description: '今有効な端末の系列を読む入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', now: '2026-01-15T09:30:00.000Z' },
  })

/**
 * ユーザーの、今有効な端末の系列（取り消されておらず、期限内のもの）を、最後に使った順に読む。
 * 端末の上限の確認と、ログイン中の端末の一覧に使う。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ refresh_tokens : "userId"
 *   refresh_tokens {
 *     string id PK "端末の系列 ID（fam）"
 *     string userId FK "ユーザー（users.id）"
 *     string currentJti "今有効な jti"
 *     string previousJti "1 つ前の jti"
 *     datetime rotatedAt "最後に jti を入れ替えた日時"
 *     datetime createdAt "ログインした日時"
 *     datetime lastUsedAt "最後にリフレッシュした日時"
 *     datetime expiresAt "有効期限"
 *     datetime absoluteExpiresAt "ログインからの上限"
 *     datetime revokedAt "取り消した日時"
 *     string revokedReason "取り消した理由"
 *     string ip "最後に使った IP"
 *     string userAgent "最後に使ったブラウザ"
 *   }
 * ```
 *
 * 発行される SQL:
 *
 * ```sql
 * SELECT id, createdAt, lastUsedAt, ip, userAgent FROM refresh_tokens
 * WHERE userId = ? AND revokedAt IS NULL AND expiresAt > ? AND absoluteExpiresAt > ?
 * ORDER BY lastUsedAt DESC
 * ```
 *
 * @param input.userId - ユーザー ID
 * @param input.now - 今の日時
 * @returns `{ id, createdAt, lastUsedAt, ip, userAgent }` の配列を返す Effect
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function readActiveRefreshTokens(input: z.infer<typeof ReadActiveRefreshTokensInput>) {
  const { userId, now } = input
  return Effect.tryPromise({
    try: () =>
      db
        .select({
          id: refreshTokens.id,
          createdAt: refreshTokens.createdAt,
          lastUsedAt: refreshTokens.lastUsedAt,
          ip: refreshTokens.ip,
          userAgent: refreshTokens.userAgent,
        })
        .from(refreshTokens)
        .where(
          and(
            eq(refreshTokens.userId, userId),
            isNull(refreshTokens.revokedAt),
            gt(refreshTokens.expiresAt, now),
            gt(refreshTokens.absoluteExpiresAt, now),
          ),
        )
        .orderBy(desc(refreshTokens.lastUsedAt))
        .all(),
    catch: (cause) => new DatabaseError({ cause }),
  })
}

const UpdateRefreshTokenRevocationInput = z
  .object({
    userId: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    familyIds: z
      .array(
        z.string().meta({ description: '端末の系列 ID。', example: 'rf9a2b3c4d5e6f7g8h9i0j1k' }),
      )
      .readonly()
      .exactOptional()
      .meta({ description: '取り消す系列 ID。省略すると、そのユーザーのすべての系列を取り消す。' }),
    reason: z
      .enum([
        'logout',
        'logout_all',
        'remote_logout',
        'password_change',
        'device_limit',
        'reuse_detected',
      ])
      .meta({ description: '取り消した理由（記録に残す）。', example: 'logout' }),
    now: z.date().meta({ description: '取り消した日時。', example: '2026-01-15T09:30:00.000Z' }),
  })
  .readonly()
  .meta({
    description: '端末の系列を取り消す入力',
    example: {
      userId: 'tz4a98xxat96iws9zmbrgj3a',
      reason: 'logout_all',
      now: '2026-01-15T09:30:00.000Z',
    },
  })

/**
 * 端末の系列を取り消す。行は消さずに、取り消した日時と理由を書く（いつ・なぜ切れたかを記録に残す）。
 * すでに取り消した系列は書き換えない（最初の理由を残す）。
 *
 * ```mermaid
 * erDiagram
 *   users ||--o{ refresh_tokens : "userId"
 *   refresh_tokens {
 *     string id PK "端末の系列 ID（fam）"
 *     string userId FK "ユーザー（users.id）"
 *     string currentJti "今有効な jti"
 *     string previousJti "1 つ前の jti"
 *     datetime rotatedAt "最後に jti を入れ替えた日時"
 *     datetime createdAt "ログインした日時"
 *     datetime lastUsedAt "最後にリフレッシュした日時"
 *     datetime expiresAt "有効期限"
 *     datetime absoluteExpiresAt "ログインからの上限"
 *     datetime revokedAt "取り消した日時"
 *     string revokedReason "取り消した理由"
 *     string ip "最後に使った IP"
 *     string userAgent "最後に使ったブラウザ"
 *   }
 * ```
 *
 * 発行される SQL（familyIds があるときだけ IN を付ける）:
 *
 * ```sql
 * UPDATE refresh_tokens SET revokedAt = ?, revokedReason = ?
 * WHERE userId = ? AND revokedAt IS NULL [AND id IN (?, ...)]
 * ```
 *
 * @param input.userId - ユーザー ID
 * @param input.familyIds - 取り消す系列 ID（省略するとすべて）
 * @param input.reason - 取り消した理由
 * @param input.now - 取り消した日時
 * @returns D1 の実行結果を返す Effect（行は返さない）
 * @throws DatabaseError D1 へのクエリが失敗したとき（→ 503）
 */
export function updateRefreshTokenRevocation(
  input: z.infer<typeof UpdateRefreshTokenRevocationInput>,
) {
  const { userId, familyIds, reason, now } = input
  return Effect.tryPromise({
    try: () =>
      db
        .update(refreshTokens)
        .set({ revokedAt: now, revokedReason: reason })
        .where(
          and(
            eq(refreshTokens.userId, userId),
            isNull(refreshTokens.revokedAt),
            familyIds === undefined ? undefined : inArray(refreshTokens.id, [...familyIds]),
          ),
        ),
    catch: (cause) => new DatabaseError({ cause }),
  })
}
