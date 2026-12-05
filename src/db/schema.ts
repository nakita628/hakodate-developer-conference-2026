import {
  customType,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { defineRelations } from 'drizzle-orm'
import { createId } from '@paralleldrive/cuid2'

const utcDateTime = customType<{ data: Date; driverData: string | number }>({
  dataType: () => 'datetime',
  toDriver: (value) => value.toISOString().replace('Z', '+00:00'),
  fromDriver: (value) => {
    if (typeof value === 'number' || /^-?\d+$/u.test(value)) return new Date(Number(value))
    const iso = value.replace(' ', 'T').replace(/ (?=[+-]\d\d:?\d\d$)/u, '')
    return new Date(/T[\d:.]+$/u.test(iso) ? `${iso}Z` : iso)
  },
})

const utcNow = (() => {
  let now: Date | undefined
  return () => {
    if (now === undefined) {
      now = new Date()
      queueMicrotask(() => {
        now = undefined
      })
    }
    return now
  }
})()

export const users = sqliteTable(
  'users',
  {
    /** ユーザー ID */
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    /** ユーザー名（登録したときの表記のまま表示する） */
    username: text('username').notNull(),
    /** ユーザー名を小文字にしたもの。大文字・小文字を区別しない一意性と検索に使う（alice がいれば Alice は登録できない） */
    usernameKey: text('usernameKey').notNull(),
    /** 表示名 */
    fullName: text('fullName').notNull(),
    /** メールアドレス */
    email: text('email').notNull(),
    /** ハッシュ化したパスワード */
    password: text('password').notNull(),
    /** プロフィール画像のキー（未設定なら null） */
    profileImg: text('profileImg'),
    /** カバー画像のキー（未設定なら null） */
    coverImg: text('coverImg'),
    /** 自己紹介 */
    bio: text('bio').notNull().default(''),
    /** 外部リンク URL */
    link: text('link').notNull().default(''),
    /** 2 段階認証（TOTP）の秘密の値。TOTP_ENCRYPTION_KEY で暗号化したもの（AES-GCM）。設定を始める前は null */
    totpSecret: text('totpSecret'),
    /** 2 段階認証を有効にした日時。設定の途中（コードを確かめる前）は null */
    totpEnabledAt: utcDateTime('totpEnabledAt'),
    /** 最後に受け付けた 6 桁のコードの番号（30 秒ごとの区切り）。同じコードを 2 回使えないようにする */
    totpLastCounter: integer('totpLastCounter'),
    /** 6 桁のコードを続けて間違えた回数。合えば 0 に戻す。上限に達したら 0 に戻して totpLockedUntil を入れる */
    totpFailedCount: integer('totpFailedCount').notNull().default(0),
    /** 6 桁のコードを受け付けない期限（コードを続けて間違えたとき）。リカバリーコードは受け付ける */
    totpLockedUntil: utcDateTime('totpLockedUntil'),
    /** 作成日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
    /** 更新日時 */
    updatedAt: utcDateTime('updatedAt').notNull().$onUpdate(utcNow),
  },
  (table) => [
    uniqueIndex('users_usernameKey_key').on(table.usernameKey),
    uniqueIndex('users_email_key').on(table.email),
  ],
)

export const recoveryCodes = sqliteTable(
  'recovery_codes',
  {
    /** リカバリーコード ID */
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    /** ユーザー ID */
    userId: text('userId').notNull(),
    /** コードの SHA-256（16 進）。コードそのものは保存しない */
    codeHash: text('codeHash').notNull(),
    /** 作った日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
    /** 使った日時（まだ使っていなければ null） */
    usedAt: utcDateTime('usedAt'),
  },
  (table) => [
    uniqueIndex('recovery_codes_codeHash_key').on(table.codeHash),
    index('recovery_codes_userId_idx').on(table.userId),
    foreignKey({
      name: 'recovery_codes_userId_fkey',
      columns: [table.userId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const refreshTokens = sqliteTable(
  'refresh_tokens',
  {
    /** 系列 ID（ログインした端末ごと。リフレッシュトークンの fam クレーム） */
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    /** ユーザー ID */
    userId: text('userId').notNull(),
    /** 今有効なリフレッシュトークンの ID（jti）。リフレッシュのたびに新しくする */
    currentJti: text('currentJti').notNull(),
    /** 1 つ前のリフレッシュトークンの ID。同時に届いたリクエストのために、入れ替えから少しの間だけ許す */
    previousJti: text('previousJti'),
    /** 最後に jti を入れ替えた日時 */
    rotatedAt: utcDateTime('rotatedAt'),
    /** ログインした日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
    /** 最後にリフレッシュした日時 */
    lastUsedAt: utcDateTime('lastUsedAt').notNull(),
    /** 有効期限（最後のリフレッシュから 30 日） */
    expiresAt: utcDateTime('expiresAt').notNull(),
    /** ログインからの有効期限の上限（90 日） */
    absoluteExpiresAt: utcDateTime('absoluteExpiresAt').notNull(),
    /** 取り消した日時（有効なら null） */
    revokedAt: utcDateTime('revokedAt'),
    /** 取り消した理由（logout / logout_all / remote_logout / password_change / device_limit / reuse_detected） */
    revokedReason: text('revokedReason'),
    /** 最後に使った IP アドレス */
    ip: text('ip'),
    /** 最後に使ったブラウザ（User-Agent） */
    userAgent: text('userAgent'),
  },
  (table) => [
    index('refresh_tokens_userId_revokedAt_idx').on(table.userId, table.revokedAt),
    foreignKey({
      name: 'refresh_tokens_userId_fkey',
      columns: [table.userId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const posts = sqliteTable(
  'posts',
  {
    /** 投稿 ID */
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    /** 本文 */
    text: text('text'),
    /** 画像のキー */
    img: text('img'),
    /** 投稿者 ID */
    authorId: text('authorId').notNull(),
    /** 作成日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
    /** 更新日時 */
    updatedAt: utcDateTime('updatedAt').notNull().$onUpdate(utcNow),
  },
  (table) => [
    index('posts_createdAt_idx').on(table.createdAt),
    index('posts_authorId_createdAt_idx').on(table.authorId, table.createdAt),
    foreignKey({
      name: 'posts_authorId_fkey',
      columns: [table.authorId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const follows = sqliteTable(
  'follows',
  {
    /** フォローする側 */
    followerId: text('followerId').notNull(),
    /** フォローされる側 */
    followingId: text('followingId').notNull(),
    /** 作成日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
  },
  (table) => [
    primaryKey({ name: 'follows_pkey', columns: [table.followerId, table.followingId] }),
    index('follows_followerId_createdAt_idx').on(table.followerId, table.createdAt),
    index('follows_followingId_createdAt_idx').on(table.followingId, table.createdAt),
    foreignKey({
      name: 'follows_followerId_fkey',
      columns: [table.followerId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      name: 'follows_followingId_fkey',
      columns: [table.followingId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const reposts = sqliteTable(
  'reposts',
  {
    /** ユーザー ID */
    userId: text('userId').notNull(),
    /** 投稿 ID */
    postId: text('postId').notNull(),
    /** 作成日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
  },
  (table) => [
    primaryKey({ name: 'reposts_pkey', columns: [table.userId, table.postId] }),
    index('reposts_postId_idx').on(table.postId),
    foreignKey({ name: 'reposts_userId_fkey', columns: [table.userId], foreignColumns: [users.id] })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({ name: 'reposts_postId_fkey', columns: [table.postId], foreignColumns: [posts.id] })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const likes = sqliteTable(
  'likes',
  {
    /** いいねしたユーザーの ID */
    userId: text('userId').notNull(),
    /** いいねされた投稿の ID */
    postId: text('postId').notNull(),
    /** 作成日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
  },
  (table) => [
    primaryKey({ name: 'likes_pkey', columns: [table.userId, table.postId] }),
    index('likes_postId_idx').on(table.postId),
    foreignKey({ name: 'likes_userId_fkey', columns: [table.userId], foreignColumns: [users.id] })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({ name: 'likes_postId_fkey', columns: [table.postId], foreignColumns: [posts.id] })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const bookmarks = sqliteTable(
  'bookmarks',
  {
    /** ブックマークしたユーザーの ID */
    userId: text('userId').notNull(),
    /** ブックマークされた投稿の ID */
    postId: text('postId').notNull(),
    /** 作成日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
  },
  (table) => [
    primaryKey({ name: 'bookmarks_pkey', columns: [table.userId, table.postId] }),
    index('bookmarks_userId_createdAt_idx').on(table.userId, table.createdAt),
    index('bookmarks_postId_idx').on(table.postId),
    foreignKey({
      name: 'bookmarks_userId_fkey',
      columns: [table.userId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      name: 'bookmarks_postId_fkey',
      columns: [table.postId],
      foreignColumns: [posts.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const comments = sqliteTable(
  'comments',
  {
    /** コメント ID */
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    /** 本文 */
    text: text('text').notNull(),
    /** コメントされた投稿の ID */
    postId: text('postId').notNull(),
    /** コメントを書いたユーザーの ID */
    authorId: text('authorId').notNull(),
    /** 作成日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
  },
  (table) => [
    index('comments_postId_createdAt_idx').on(table.postId, table.createdAt),
    index('comments_authorId_idx').on(table.authorId),
    foreignKey({
      name: 'comments_postId_fkey',
      columns: [table.postId],
      foreignColumns: [posts.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      name: 'comments_authorId_fkey',
      columns: [table.authorId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const mentions = sqliteTable(
  'mentions',
  {
    /** 投稿 ID */
    postId: text('postId').notNull(),
    /** メンションされたユーザーの ID */
    userId: text('userId').notNull(),
    /** 作成日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
  },
  (table) => [
    primaryKey({ name: 'mentions_pkey', columns: [table.postId, table.userId] }),
    index('mentions_userId_idx').on(table.userId),
    foreignKey({
      name: 'mentions_postId_fkey',
      columns: [table.postId],
      foreignColumns: [posts.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      name: 'mentions_userId_fkey',
      columns: [table.userId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const notifications = sqliteTable(
  'notifications',
  {
    /** 通知 ID */
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    /** 種類 */
    type: text('type', { enum: ['follow', 'mention', 'like', 'comment'] }).notNull(),
    /** 既読フラグ */
    read: integer('read', { mode: 'boolean' }).notNull().default(false),
    /** 通知を発生させたユーザーの ID */
    fromId: text('fromId').notNull(),
    /** 通知先ユーザーの ID */
    toId: text('toId').notNull(),
    /** 通知のもとになった投稿の ID（mention / like / comment のとき。follow では null） */
    postId: text('postId'),
    /** 作成日時 */
    createdAt: utcDateTime('createdAt').notNull().$defaultFn(utcNow),
  },
  (table) => [
    index('notifications_toId_createdAt_idx').on(table.toId, table.createdAt),
    uniqueIndex('notifications_fromId_toId_type_postId_key').on(
      table.fromId,
      table.toId,
      table.type,
      table.postId,
    ),
    foreignKey({
      name: 'notifications_fromId_fkey',
      columns: [table.fromId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      name: 'notifications_toId_fkey',
      columns: [table.toId],
      foreignColumns: [users.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      name: 'notifications_postId_fkey',
      columns: [table.postId],
      foreignColumns: [posts.id],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
  ],
)

export const relations = defineRelations(
  {
    users,
    recoveryCodes,
    refreshTokens,
    posts,
    follows,
    reposts,
    likes,
    bookmarks,
    comments,
    mentions,
    notifications,
  },
  (r) => ({
    users: {
      posts: r.many.posts(),
      reposts: r.many.reposts(),
      likes: r.many.likes(),
      bookmarks: r.many.bookmarks(),
      comments: r.many.comments(),
      following: r.many.follows({ alias: 'Following' }),
      followers: r.many.follows({ alias: 'Followers' }),
      notificationsFrom: r.many.notifications({ alias: 'NotificationFrom' }),
      notificationsTo: r.many.notifications({ alias: 'NotificationTo' }),
      refreshTokens: r.many.refreshTokens(),
      recoveryCodes: r.many.recoveryCodes(),
      mentions: r.many.mentions(),
    },
    recoveryCodes: {
      user: r.one.users({ from: r.recoveryCodes.userId, to: r.users.id, optional: false }),
    },
    refreshTokens: {
      user: r.one.users({ from: r.refreshTokens.userId, to: r.users.id, optional: false }),
    },
    posts: {
      author: r.one.users({ from: r.posts.authorId, to: r.users.id, optional: false }),
      reposts: r.many.reposts(),
      likes: r.many.likes(),
      bookmarks: r.many.bookmarks(),
      comments: r.many.comments(),
      mentions: r.many.mentions(),
      notifications: r.many.notifications(),
    },
    follows: {
      follower: r.one.users({
        from: r.follows.followerId,
        to: r.users.id,
        optional: false,
        alias: 'Following',
      }),
      following: r.one.users({
        from: r.follows.followingId,
        to: r.users.id,
        optional: false,
        alias: 'Followers',
      }),
    },
    reposts: {
      user: r.one.users({ from: r.reposts.userId, to: r.users.id, optional: false }),
      post: r.one.posts({ from: r.reposts.postId, to: r.posts.id, optional: false }),
    },
    likes: {
      user: r.one.users({ from: r.likes.userId, to: r.users.id, optional: false }),
      post: r.one.posts({ from: r.likes.postId, to: r.posts.id, optional: false }),
    },
    bookmarks: {
      user: r.one.users({ from: r.bookmarks.userId, to: r.users.id, optional: false }),
      post: r.one.posts({ from: r.bookmarks.postId, to: r.posts.id, optional: false }),
    },
    comments: {
      post: r.one.posts({ from: r.comments.postId, to: r.posts.id, optional: false }),
      author: r.one.users({ from: r.comments.authorId, to: r.users.id, optional: false }),
    },
    mentions: {
      post: r.one.posts({ from: r.mentions.postId, to: r.posts.id, optional: false }),
      user: r.one.users({ from: r.mentions.userId, to: r.users.id, optional: false }),
    },
    notifications: {
      from: r.one.users({
        from: r.notifications.fromId,
        to: r.users.id,
        optional: false,
        alias: 'NotificationFrom',
      }),
      to: r.one.users({
        from: r.notifications.toId,
        to: r.users.id,
        optional: false,
        alias: 'NotificationTo',
      }),
      post: r.one.posts({ from: r.notifications.postId, to: r.posts.id }),
    },
  }),
)
