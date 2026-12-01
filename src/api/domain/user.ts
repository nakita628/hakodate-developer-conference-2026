import * as z from 'zod'

import * as MediaDomain from './media'

const MakeUserSummaryInput = z
  .object({
    id: z.string().meta({
      description: 'ユーザー ID。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
    username: z
      .string()
      .meta({ description: 'ログインに使うユーザー名（アプリ全体で一意）。', example: 'alice' }),
    fullName: z.string().meta({
      description: 'ユーザー名の代わりに表示する表示名。',
      example: 'Alice',
    }),
    profileImg: z.string().nullable().meta({
      description: 'アバターのオブジェクトキー。未設定なら null。',
      example: 'avatars/tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'ユーザー概要を組み立てる入力',
    example: {
      id: 'tz4a98xxat96iws9zmbrgj3a',
      username: 'alice',
      fullName: 'Alice',
      profileImg: 'avatars/tz4a98xxat96iws9zmbrgj3a',
    },
  })

/**
 * ユーザーの概要（投稿者・通知の送り主など、他のレスポンスに埋め込む形）を組み立てる。
 * D1 には触れない純粋関数。
 *
 * @param input.id - ユーザー ID
 * @param input.username - ログインに使うユーザー名（アプリ全体で一意）
 * @param input.fullName - ユーザー名の代わりに表示する表示名
 * @param input.profileImg - アバターのキー。未設定なら null
 * @returns ユーザー概要。profileImg は配信 URL（`/api/media/...`）に変換済み
 *
 * @example
 * ```ts
 * makeUserSummary({
 *   id: 'tz4a98xxat96iws9zmbrgj3a',
 *   username: 'alice',
 *   fullName: 'Alice',
 *   profileImg: 'avatars/tz4a98xxat96iws9zmbrgj3a',
 * })
 * // => { id: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice', fullName: 'Alice',
 * //      profileImg: '/api/media/avatars/tz4a98xxat96iws9zmbrgj3a' }
 * ```
 */
export function makeUserSummary(input: z.infer<typeof MakeUserSummaryInput>) {
  return {
    id: input.id,
    username: input.username,
    fullName: input.fullName,
    profileImg: MediaDomain.makeMediaUrl({ key: input.profileImg }),
  } as const
}

const MakeAuthUserInput = z
  .object({
    id: z.string().meta({ description: 'ユーザー ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    username: z
      .string()
      .meta({ description: 'ログインに使うユーザー名（アプリ全体で一意）。', example: 'alice' }),
    fullName: z.string().meta({
      description: 'ユーザー名の代わりに表示する表示名。',
      example: 'Alice',
    }),
    email: z.email().meta({
      description: 'メールアドレス（アプリ全体で一意）。',
      example: 'alice@example.com',
    }),
    profileImg: z.string().nullable().meta({
      description: 'アバターのオブジェクトキー。未設定なら null。',
      example: 'avatars/tz4a98xxat96iws9zmbrgj3a',
    }),
    coverImg: z.string().nullable().meta({
      description: 'カバー画像のオブジェクトキー。未設定なら null。',
      example: 'covers/tz4a98xxat96iws9zmbrgj3a',
    }),
    bio: z.string().meta({
      description: 'プロフィールに表示する自己紹介。',
      example: 'Web とコーヒーが好きです',
    }),
    link: z.string().meta({ description: '外部リンク URL。', example: 'https://example.com' }),
  })
  .readonly()
  .meta({
    description: '認証済みユーザーを組み立てる入力',
    example: {
      id: 'tz4a98xxat96iws9zmbrgj3a',
      username: 'alice',
      fullName: 'Alice',
      email: 'alice@example.com',
      profileImg: 'avatars/tz4a98xxat96iws9zmbrgj3a',
      coverImg: 'covers/tz4a98xxat96iws9zmbrgj3a',
      bio: 'Web とコーヒーが好きです',
      link: 'https://example.com',
    },
  })

/**
 * ログイン中のユーザー本人に返す表現を組み立てる。D1 には触れない純粋関数。
 *
 * email を含むので、本人宛てのレスポンス（新規登録・ログイン・`GET /auth/me`・プロフィール更新）にだけ使う。
 * 入力に password（ログイン時の readAuthUserByUsername の行など）が混ざっていても、出力には含めない。
 *
 * @param input.id - ユーザー ID
 * @param input.username - ログインに使うユーザー名（アプリ全体で一意）
 * @param input.fullName - ユーザー名の代わりに表示する表示名
 * @param input.email - メールアドレス（アプリ全体で一意）
 * @param input.profileImg - アバターのオブジェクトキー。未設定なら null
 * @param input.coverImg - カバー画像のオブジェクトキー。未設定なら null
 * @param input.bio - プロフィールに表示する自己紹介
 * @param input.link - 外部リンク URL
 * @returns 本人向けのユーザー。profileImg / coverImg は配信 URL に変換済み（未設定なら null）
 *
 * @example
 * ```ts
 * makeAuthUser({
 *   id: 'tz4a98xxat96iws9zmbrgj3a',
 *   username: 'alice',
 *   fullName: 'Alice',
 *   email: 'alice@example.com',
 *   profileImg: 'avatars/tz4a98xxat96iws9zmbrgj3a',
 *   coverImg: null,
 *   bio: 'Web とコーヒーが好きです',
 *   link: 'https://example.com',
 * })
 * // => { ...同じ値, profileImg: '/api/media/avatars/tz4a98xxat96iws9zmbrgj3a', coverImg: null }
 * ```
 */
export function makeAuthUser(input: z.infer<typeof MakeAuthUserInput>) {
  return {
    id: input.id,
    username: input.username,
    fullName: input.fullName,
    email: input.email,
    profileImg: MediaDomain.makeMediaUrl({ key: input.profileImg }),
    coverImg: MediaDomain.makeMediaUrl({ key: input.coverImg }),
    bio: input.bio,
    link: input.link,
  } as const
}

const MakeUserProfileInput = z
  .object({
    user: z
      .object({
        id: z.string(),
        username: z.string(),
        fullName: z.string(),
        profileImg: z.string().nullable(),
        coverImg: z.string().nullable(),
        bio: z.string(),
        link: z.string(),
        createdAt: z.date(),
      })
      .readonly()
      .meta({ description: 'プロフィールの元になる users の行。' }),
    followersCount: z.number().meta({ description: 'フォロワー数。', example: 128 }),
    followingCount: z.number().meta({ description: 'フォロー数。', example: 87 }),
    isFollowing: z
      .boolean()
      .meta({ description: '閲覧者がこのユーザーをフォローしているか。', example: true }),
  })
  .readonly()
  .meta({
    description: 'プロフィールを組み立てる入力',
  })

/**
 * プロフィールページの表現を組み立てる。D1 には触れない純粋関数。
 *
 * users の行に、フォロワー数・フォロー数・閲覧者がフォロー中かを足す。email は含まない。
 *
 * @param input.user - プロフィールの元になる users の行（email / password を除いた列）
 * @param input.followersCount - このユーザーのフォロワー数
 * @param input.followingCount - このユーザーがフォローしている数
 * @param input.isFollowing - 閲覧者がこのユーザーをフォローしているか
 * @returns プロフィール。profileImg / coverImg は配信 URL に変換済み（未設定なら null）
 *
 * @example
 * ```ts
 * makeUserProfile({
 *   user: {
 *     id: 'tz4a98xxat96iws9zmbrgj3a',
 *     username: 'alice',
 *     fullName: 'Alice',
 *     profileImg: null,
 *     coverImg: 'covers/tz4a98xxat96iws9zmbrgj3a',
 *     bio: '',
 *     link: '',
 *     createdAt: new Date('2026-01-15T09:30:00.000Z'),
 *   },
 *   followersCount: 128,
 *   followingCount: 87,
 *   isFollowing: true,
 * })
 * // => { id: 'tz4a98xxat96iws9zmbrgj3a', username: 'alice', ..., profileImg: null,
 * //      coverImg: '/api/media/covers/tz4a98xxat96iws9zmbrgj3a',
 * //      followersCount: 128, followingCount: 87, isFollowing: true, createdAt: Date(...) }
 * ```
 */
export function makeUserProfile(input: z.infer<typeof MakeUserProfileInput>) {
  return {
    id: input.user.id,
    username: input.user.username,
    fullName: input.user.fullName,
    profileImg: MediaDomain.makeMediaUrl({ key: input.user.profileImg }),
    coverImg: MediaDomain.makeMediaUrl({ key: input.user.coverImg }),
    bio: input.user.bio,
    link: input.user.link,
    followersCount: input.followersCount,
    followingCount: input.followingCount,
    isFollowing: input.isFollowing,
    createdAt: input.user.createdAt,
  } as const
}

const IsSameUserInput = z
  .object({
    userId: z
      .string()
      .meta({ description: '操作するユーザーの ID。', example: 'tz4a98xxat96iws9zmbrgj3a' }),
    targetId: z.string().meta({
      description: '操作の対象になるユーザーの ID。',
      example: 'k9x2m4p7q1r8s3t6u0v5w2y8',
    }),
  })
  .readonly()
  .meta({
    description: '同じユーザーかを判定する入力',
    example: { userId: 'tz4a98xxat96iws9zmbrgj3a', targetId: 'k9x2m4p7q1r8s3t6u0v5w2y8' },
  })

/**
 * 操作するユーザーと対象のユーザーが同じかを判定する。D1 には触れない純粋関数。
 *
 * 自分自身をフォローさせない、などの判断に使う。
 *
 * @param input.userId - 操作するユーザーの ID（ログイン中のユーザー）
 * @param input.targetId - 操作の対象になるユーザーの ID
 * @returns 同じユーザーなら true
 *
 * @example
 * ```ts
 * isSameUser({ userId: 'tz4a98xxat96iws9zmbrgj3a', targetId: 'tz4a98xxat96iws9zmbrgj3a' }) // => true
 * isSameUser({ userId: 'tz4a98xxat96iws9zmbrgj3a', targetId: 'k9x2m4p7q1r8s3t6u0v5w2y8' }) // => false
 * ```
 */
export function isSameUser(input: z.infer<typeof IsSameUserInput>) {
  return input.userId === input.targetId
}
