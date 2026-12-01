import { env } from 'cloudflare:workers'
import { drizzle } from 'drizzle-orm/d1'

import { relations } from '@/db'

/**
 * D1（バインディング `DB`）につないだ drizzle のクライアント。service はすべてこれでクエリを発行する。
 *
 * `relations`（schema.prisma から生成した関係定義）を渡しているので、`db.query.*` のリレーショナル
 * クエリも使える。クエリの失敗は各 service の `Effect.tryPromise` で DatabaseError に包む。
 */
export const db = drizzle(env.DB, { relations })
