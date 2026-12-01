import * as z from 'zod'

const ReadRefreshDecisionInput = z
  .object({
    family: z
      .object({
        userId: z
          .string()
          .meta({ description: '系列のユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
        currentJti: z.string().meta({ description: '今有効な jti。', example: 'jt2' }),
        previousJti: z.string().nullable().meta({ description: '1 つ前の jti。', example: 'jt1' }),
        rotatedAt: z.date().nullable().meta({
          description: '最後に jti を入れ替えた日時。',
          example: '2026-01-15T09:30:00.000Z',
        }),
        expiresAt: z
          .date()
          .meta({ description: '有効期限。', example: '2026-02-14T09:30:00.000Z' }),
        absoluteExpiresAt: z.date().meta({
          description: 'ログインからの有効期限の上限。',
          example: '2026-04-15T09:30:00.000Z',
        }),
        revokedAt: z.date().nullable().meta({ description: '取り消した日時。', example: null }),
      })
      .readonly()
      .meta({ description: 'refresh_tokens の行（端末の系列）' }),
    userId: z.string().meta({
      description: 'リフレッシュトークンの sub。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    jti: z.string().meta({ description: 'リフレッシュトークンの jti。', example: 'jt2' }),
    now: z.date().meta({ description: '今の日時。', example: '2026-01-15T09:30:30.000Z' }),
    graceSec: z.number().meta({
      description: '入れ替えたあとの 1 つ前の jti を許す秒数。',
      example: 60,
    }),
  })
  .readonly()
  .meta({ description: 'リフレッシュトークンをどう扱うかを決める入力' })

/**
 * リフレッシュトークンを、端末の系列（refresh_tokens の行）と照らし合わせてどう扱うかを決める。D1 には触れない純粋関数。
 *
 * - `rotate`: 今有効な jti。新しい jti に入れ替えて、トークンを出し直す
 * - `grace`: 1 つ前の jti で、入れ替えから graceSec 秒以内。同時に届いたリクエストなので、入れ替えずに今の jti で出し直す
 * - `reuse`: それより古い jti。盗まれたトークンが使われた可能性があるので、系列ごと取り消す
 * - `revoked` / `expired` / `invalid`: 取り消し済み・期限切れ・別のユーザーの系列。ログインし直してもらう
 *
 * @param input.family - refresh_tokens の行（端末の系列）
 * @param input.userId - リフレッシュトークンの sub
 * @param input.jti - リフレッシュトークンの jti
 * @param input.now - 今の日時
 * @param input.graceSec - 入れ替えたあとの 1 つ前の jti を許す秒数
 * @returns `rotate` / `grace` / `reuse` / `revoked` / `expired` / `invalid` のどれか
 * @example
 * ```ts
 * readRefreshDecision({
 *   family: { userId: 'u1', currentJti: 'jt2', previousJti: 'jt1', rotatedAt: new Date('2026-01-15T09:30:00Z'),
 *     expiresAt: new Date('2026-02-14T09:30:00Z'), absoluteExpiresAt: new Date('2026-04-15T09:30:00Z'), revokedAt: null },
 *   userId: 'u1', jti: 'jt1', now: new Date('2026-01-15T09:30:30Z'), graceSec: 60,
 * })
 * // => 'grace'
 * ```
 */
export function readRefreshDecision(input: z.infer<typeof ReadRefreshDecisionInput>) {
  const { family, userId, jti, now, graceSec } = input
  if (family.userId !== userId) return 'invalid'
  if (family.revokedAt !== null) return 'revoked'
  if (now >= family.expiresAt || now >= family.absoluteExpiresAt) return 'expired'
  if (jti === family.currentJti) return 'rotate'
  const inGrace =
    jti === family.previousJti &&
    family.rotatedAt !== null &&
    now.getTime() - family.rotatedAt.getTime() <= graceSec * 1000
  return inGrace ? 'grace' : 'reuse'
}

const ReadDevicesToRevokeInput = z
  .object({
    devices: z
      .array(
        z
          .object({
            id: z.string().meta({ description: '系列 ID。', example: 'rf1' }),
            lastUsedAt: z.date().meta({
              description: '最後にリフレッシュした日時。',
              example: '2026-01-15T09:30:00.000Z',
            }),
          })
          .readonly(),
      )
      .readonly()
      .meta({ description: '今有効な端末の系列' }),
    max: z.number().meta({ description: '同時にログインできる端末の数。', example: 5 }),
  })
  .readonly()
  .meta({ description: '新しくログインするときに取り消す端末を選ぶ入力' })

/**
 * 新しい端末でログインするときに、上限を超えないよう取り消す端末を選ぶ。D1 には触れない純粋関数。
 * 新しい端末で 1 台増えるので、今有効な端末が max 台以上なら、いちばん長く使っていないものから順に選ぶ。
 *
 * @param input.devices - 今有効な端末の系列
 * @param input.max - 同時にログインできる端末の数
 * @returns 取り消す系列 ID の配列（取り消さなくてよければ空）
 * @example
 * ```ts
 * readDevicesToRevoke({
 *   devices: [
 *     { id: 'a', lastUsedAt: new Date('2026-01-03T00:00:00Z') },
 *     { id: 'b', lastUsedAt: new Date('2026-01-01T00:00:00Z') },
 *   ],
 *   max: 2,
 * })
 * // => ['b']
 * ```
 */
export function readDevicesToRevoke(input: z.infer<typeof ReadDevicesToRevokeInput>) {
  const { devices, max } = input
  const excess = devices.length - (max - 1)
  if (excess <= 0) return [] as const
  return devices
    .toSorted((a, b) => a.lastUsedAt.getTime() - b.lastUsedAt.getTime())
    .slice(0, excess)
    .map((device) => device.id)
}
