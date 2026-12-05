# Schema docs

![ER diagram](er.svg)

<details>
<summary>The whole schema as SQL</summary>

```sql
CREATE TABLE `bookmarks` (
	`userId` text NOT NULL,
	`postId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `bookmarks_pkey` PRIMARY KEY(`userId`, `postId`),
	CONSTRAINT `bookmarks_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `bookmarks_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `comments` (
	`id` text PRIMARY KEY,
	`text` text NOT NULL,
	`postId` text NOT NULL,
	`authorId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `comments_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `comments_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `follows` (
	`followerId` text NOT NULL,
	`followingId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `follows_pkey` PRIMARY KEY(`followerId`, `followingId`),
	CONSTRAINT `follows_followerId_fkey` FOREIGN KEY (`followerId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `follows_followingId_fkey` FOREIGN KEY (`followingId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `likes` (
	`userId` text NOT NULL,
	`postId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `likes_pkey` PRIMARY KEY(`userId`, `postId`),
	CONSTRAINT `likes_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `likes_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `mentions` (
	`postId` text NOT NULL,
	`userId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `mentions_pkey` PRIMARY KEY(`postId`, `userId`),
	CONSTRAINT `mentions_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `mentions_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `notifications` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	`fromId` text NOT NULL,
	`toId` text NOT NULL,
	`postId` text,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `notifications_fromId_fkey` FOREIGN KEY (`fromId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `notifications_toId_fkey` FOREIGN KEY (`toId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `notifications_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `posts` (
	`id` text PRIMARY KEY,
	`text` text,
	`img` text,
	`authorId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	`updatedAt` datetime NOT NULL,
	CONSTRAINT `posts_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `recovery_codes` (
	`id` text PRIMARY KEY,
	`userId` text NOT NULL,
	`codeHash` text NOT NULL,
	`createdAt` datetime NOT NULL,
	`usedAt` datetime,
	CONSTRAINT `recovery_codes_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `refresh_tokens` (
	`id` text PRIMARY KEY,
	`userId` text NOT NULL,
	`currentJti` text NOT NULL,
	`previousJti` text,
	`rotatedAt` datetime,
	`createdAt` datetime NOT NULL,
	`lastUsedAt` datetime NOT NULL,
	`expiresAt` datetime NOT NULL,
	`absoluteExpiresAt` datetime NOT NULL,
	`revokedAt` datetime,
	`revokedReason` text,
	`ip` text,
	`userAgent` text,
	CONSTRAINT `refresh_tokens_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `reposts` (
	`userId` text NOT NULL,
	`postId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `reposts_pkey` PRIMARY KEY(`userId`, `postId`),
	CONSTRAINT `reposts_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `reposts_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE `users` (
	`id` text PRIMARY KEY,
	`username` text NOT NULL,
	`usernameKey` text NOT NULL,
	`fullName` text NOT NULL,
	`email` text NOT NULL,
	`password` text NOT NULL,
	`profileImg` text,
	`coverImg` text,
	`bio` text DEFAULT '' NOT NULL,
	`link` text DEFAULT '' NOT NULL,
	`totpSecret` text,
	`totpEnabledAt` datetime,
	`totpLastCounter` integer,
	`totpFailedCount` integer DEFAULT 0 NOT NULL,
	`totpLockedUntil` datetime,
	`createdAt` datetime NOT NULL,
	`updatedAt` datetime NOT NULL
);

CREATE INDEX `bookmarks_userId_createdAt_idx` ON `bookmarks` (`userId`,`createdAt`);

CREATE INDEX `bookmarks_postId_idx` ON `bookmarks` (`postId`);

CREATE INDEX `comments_postId_createdAt_idx` ON `comments` (`postId`,`createdAt`);

CREATE INDEX `comments_authorId_idx` ON `comments` (`authorId`);

CREATE INDEX `follows_followerId_createdAt_idx` ON `follows` (`followerId`,`createdAt`);

CREATE INDEX `follows_followingId_createdAt_idx` ON `follows` (`followingId`,`createdAt`);

CREATE INDEX `likes_postId_idx` ON `likes` (`postId`);

CREATE INDEX `mentions_userId_idx` ON `mentions` (`userId`);

CREATE INDEX `notifications_toId_createdAt_idx` ON `notifications` (`toId`,`createdAt`);

CREATE UNIQUE INDEX `notifications_fromId_toId_type_postId_key` ON `notifications` (`fromId`,`toId`,`type`,`postId`);

CREATE INDEX `posts_createdAt_idx` ON `posts` (`createdAt`);

CREATE INDEX `posts_authorId_createdAt_idx` ON `posts` (`authorId`,`createdAt`);

CREATE UNIQUE INDEX `recovery_codes_codeHash_key` ON `recovery_codes` (`codeHash`);

CREATE INDEX `recovery_codes_userId_idx` ON `recovery_codes` (`userId`);

CREATE INDEX `refresh_tokens_userId_revokedAt_idx` ON `refresh_tokens` (`userId`,`revokedAt`);

CREATE INDEX `reposts_postId_idx` ON `reposts` (`postId`);

CREATE UNIQUE INDEX `users_usernameKey_key` ON `users` (`usernameKey`);

CREATE UNIQUE INDEX `users_email_key` ON `users` (`email`);
```

</details>

## Contents

| Table                                 | Name in the database | Description |
| ------------------------------------- | -------------------- | ----------- |
| [users](#table-users)                 | `users`              |             |
| [recoveryCodes](#table-recoveryCodes) | `recovery_codes`     |             |
| [refreshTokens](#table-refreshTokens) | `refresh_tokens`     |             |
| [posts](#table-posts)                 | `posts`              |             |
| [follows](#table-follows)             | `follows`            |             |
| [reposts](#table-reposts)             | `reposts`            |             |
| [likes](#table-likes)                 | `likes`              |             |
| [bookmarks](#table-bookmarks)         | `bookmarks`          |             |
| [comments](#table-comments)           | `comments`           |             |
| [mentions](#table-mentions)           | `mentions`           |             |
| [notifications](#table-notifications) | `notifications`      |             |

## Tables

<a id="table-users"></a>

### users

![users and the tables it relates to](tables/users.svg)

| Column            | Type          | Constraints | Default         | Description                                                                                                       |
| ----------------- | ------------- | ----------- | --------------- | ----------------------------------------------------------------------------------------------------------------- |
| `id`              | `text`        | PK NOT NULL | `.$defaultFn()` | ユーザー ID                                                                                                       |
| `username`        | `text`        | NOT NULL    |                 | ユーザー名（登録したときの表記のまま表示する）                                                                    |
| `usernameKey`     | `text`        | NOT NULL    |                 | ユーザー名を小文字にしたもの。大文字・小文字を区別しない一意性と検索に使う（alice がいれば Alice は登録できない） |
| `fullName`        | `text`        | NOT NULL    |                 | 表示名                                                                                                            |
| `email`           | `text`        | NOT NULL    |                 | メールアドレス                                                                                                    |
| `password`        | `text`        | NOT NULL    |                 | ハッシュ化したパスワード                                                                                          |
| `profileImg`      | `text`        | NULL        |                 | プロフィール画像のキー（未設定なら null）                                                                         |
| `coverImg`        | `text`        | NULL        |                 | カバー画像のキー（未設定なら null）                                                                               |
| `bio`             | `text`        | NOT NULL    | `.default('')`  | 自己紹介                                                                                                          |
| `link`            | `text`        | NOT NULL    | `.default('')`  | 外部リンク URL                                                                                                    |
| `totpSecret`      | `text`        | NULL        |                 | 2 段階認証（TOTP）の秘密の値。TOTP_ENCRYPTION_KEY で暗号化したもの（AES-GCM）。設定を始める前は null              |
| `totpEnabledAt`   | `utcDateTime` | NULL        |                 | 2 段階認証を有効にした日時。設定の途中（コードを確かめる前）は null                                               |
| `totpLastCounter` | `integer`     | NULL        |                 | 最後に受け付けた 6 桁のコードの番号（30 秒ごとの区切り）。同じコードを 2 回使えないようにする                     |
| `totpFailedCount` | `integer`     | NOT NULL    | `.default(0)`   | 6 桁のコードを続けて間違えた回数。合えば 0 に戻す。上限に達したら 0 に戻して totpLockedUntil を入れる             |
| `totpLockedUntil` | `utcDateTime` | NULL        |                 | 6 桁のコードを受け付けない期限（コードを続けて間違えたとき）。リカバリーコードは受け付ける                        |
| `createdAt`       | `utcDateTime` | NOT NULL    | `.$defaultFn()` | 作成日時                                                                                                          |
| `updatedAt`       | `utcDateTime` | NOT NULL    | `.$onUpdate()`  | 更新日時                                                                                                          |

#### Definition

```sql
CREATE TABLE `users` (
	`id` text PRIMARY KEY,
	`username` text NOT NULL,
	`usernameKey` text NOT NULL,
	`fullName` text NOT NULL,
	`email` text NOT NULL,
	`password` text NOT NULL,
	`profileImg` text,
	`coverImg` text,
	`bio` text DEFAULT '' NOT NULL,
	`link` text DEFAULT '' NOT NULL,
	`totpSecret` text,
	`totpEnabledAt` datetime,
	`totpLastCounter` integer,
	`totpFailedCount` integer DEFAULT 0 NOT NULL,
	`totpLockedUntil` datetime,
	`createdAt` datetime NOT NULL,
	`updatedAt` datetime NOT NULL
);

CREATE UNIQUE INDEX `users_usernameKey_key` ON `users` (`usernameKey`);

CREATE UNIQUE INDEX `users_email_key` ON `users` (`email`);
```

#### Indexes

- UNIQUE `usernameKey`
- UNIQUE `email`

#### Referenced by

- `id` → [recoveryCodes.userId](#table-recoveryCodes) (one to many, on delete cascade, on update cascade)
- `id` → [refreshTokens.userId](#table-refreshTokens) (one to many, on delete cascade, on update cascade)
- `id` → [posts.authorId](#table-posts) (one to many, on delete cascade, on update cascade)
- `id` → [follows.followerId](#table-follows) (one to many, on delete cascade, on update cascade)
- `id` → [follows.followingId](#table-follows) (one to many, on delete cascade, on update cascade)
- `id` → [reposts.userId](#table-reposts) (one to many, on delete cascade, on update cascade)
- `id` → [likes.userId](#table-likes) (one to many, on delete cascade, on update cascade)
- `id` → [bookmarks.userId](#table-bookmarks) (one to many, on delete cascade, on update cascade)
- `id` → [comments.authorId](#table-comments) (one to many, on delete cascade, on update cascade)
- `id` → [mentions.userId](#table-mentions) (one to many, on delete cascade, on update cascade)
- `id` → [notifications.fromId](#table-notifications) (one to many, on delete cascade, on update cascade)
- `id` → [notifications.toId](#table-notifications) (one to many, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of users.

```ts
db.select().from(users)
```

```sql
select "id", "username", "usernameKey", "fullName", "email", "password", "profileImg", "coverImg", "bio", "link", "totpSecret", "totpEnabledAt", "totpLastCounter", "totpFailedCount", "totpLockedUntil", "createdAt", "updatedAt"
from "users"
```

**Count**: How many rows users has.

```ts
db.select({ count: count() }).from(users)
```

```sql
select count(*)
from "users"
```

**Find many with relations**: The rows of users with what they relate to, through the relational query API.

```ts
db.query.users.findMany({
  with: {
    posts: true,
    reposts: true,
    likes: true,
    bookmarks: true,
    comments: true,
    following: true,
    followers: true,
    notificationsFrom: true,
    notificationsTo: true,
    refreshTokens: true,
    recoveryCodes: true,
    mentions: true,
  },
})
```

```sql
select "d0"."id" as "id", "d0"."username" as "username", "d0"."usernameKey" as "usernameKey", "d0"."fullName" as "fullName", "d0"."email" as "email", "d0"."password" as "password", "d0"."profileImg" as "profileImg", "d0"."coverImg" as "coverImg", "d0"."bio" as "bio", "d0"."link" as "link", "d0"."totpSecret" as "totpSecret", "d0"."totpEnabledAt" as "totpEnabledAt", "d0"."totpLastCounter" as "totpLastCounter", "d0"."totpFailedCount" as "totpFailedCount", "d0"."totpLockedUntil" as "totpLockedUntil", "d0"."createdAt" as "createdAt", "d0"."updatedAt" as "updatedAt", (select json_group_array(json_object('id', "id", 'text', "text", 'img', "img", 'authorId', "authorId", 'createdAt', "createdAt", 'updatedAt', "updatedAt")) as "r" from (select "d1"."id" as "id", "d1"."text" as "text", "d1"."img" as "img", "d1"."authorId" as "authorId", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "posts" as "d1" where "d0"."id" = "d1"."authorId") as "t") as "posts", (select json_group_array(json_object('userId', "userId", 'postId', "postId", 'createdAt', "createdAt")) as "r" from (select "d1"."userId" as "userId", "d1"."postId" as "postId", "d1"."createdAt" as "createdAt" from "reposts" as "d1" where "d0"."id" = "d1"."userId") as "t") as "reposts", (select json_group_array(json_object('userId', "userId", 'postId', "postId", 'createdAt', "createdAt")) as "r" from (select "d1"."userId" as "userId", "d1"."postId" as "postId", "d1"."createdAt" as "createdAt" from "likes" as "d1" where "d0"."id" = "d1"."userId") as "t") as "likes", (select json_group_array(json_object('userId', "userId", 'postId', "postId", 'createdAt', "createdAt")) as "r" from (select "d1"."userId" as "userId", "d1"."postId" as "postId", "d1"."createdAt" as "createdAt" from "bookmarks" as "d1" where "d0"."id" = "d1"."userId") as "t") as "bookmarks", (select json_group_array(json_object('id', "id", 'text', "text", 'postId', "postId", 'authorId', "authorId", 'createdAt', "createdAt")) as "r" from (select "d1"."id" as "id", "d1"."text" as "text", "d1"."postId" as "postId", "d1"."authorId" as "authorId", "d1"."createdAt" as "createdAt" from "comments" as "d1" where "d0"."id" = "d1"."authorId") as "t") as "comments", (select json_group_array(json_object('followerId', "followerId", 'followingId', "followingId", 'createdAt', "createdAt")) as "r" from (select "d1"."followerId" as "followerId", "d1"."followingId" as "followingId", "d1"."createdAt" as "createdAt" from "follows" as "d1" where "d0"."id" = "d1"."followerId") as "t") as "following", (select json_group_array(json_object('followerId', "followerId", 'followingId', "followingId", 'createdAt', "createdAt")) as "r" from (select "d1"."followerId" as "followerId", "d1"."followingId" as "followingId", "d1"."createdAt" as "createdAt" from "follows" as "d1" where "d0"."id" = "d1"."followingId") as "t") as "followers", (select json_group_array(json_object('id', "id", 'type', "type", 'read', "read", 'fromId', "fromId", 'toId', "toId", 'postId', "postId", 'createdAt', "createdAt")) as "r" from (select "d1"."id" as "id", "d1"."type" as "type", "d1"."read" as "read", "d1"."fromId" as "fromId", "d1"."toId" as "toId", "d1"."postId" as "postId", "d1"."createdAt" as "createdAt" from "notifications" as "d1" where "d0"."id" = "d1"."fromId") as "t") as "notificationsFrom", (select json_group_array(json_object('id', "id", 'type', "type", 'read', "read", 'fromId', "fromId", 'toId', "toId", 'postId', "postId", 'createdAt', "createdAt")) as "r" from (select "d1"."id" as "id", "d1"."type" as "type", "d1"."read" as "read", "d1"."fromId" as "fromId", "d1"."toId" as "toId", "d1"."postId" as "postId", "d1"."createdAt" as "createdAt" from "notifications" as "d1" where "d0"."id" = "d1"."toId") as "t") as "notificationsTo", (select json_group_array(json_object('id', "id", 'userId', "userId", 'currentJti', "currentJti", 'previousJti', "previousJti", 'rotatedAt', "rotatedAt", 'createdAt', "createdAt", 'lastUsedAt', "lastUsedAt", 'expiresAt', "expiresAt", 'absoluteExpiresAt', "absoluteExpiresAt", 'revokedAt', "revokedAt", 'revokedReason', "revokedReason", 'ip', "ip", 'userAgent', "userAgent")) as "r" from (select "d1"."id" as "id", "d1"."userId" as "userId", "d1"."currentJti" as "currentJti", "d1"."previousJti" as "previousJti", "d1"."rotatedAt" as "rotatedAt", "d1"."createdAt" as "createdAt", "d1"."lastUsedAt" as "lastUsedAt", "d1"."expiresAt" as "expiresAt", "d1"."absoluteExpiresAt" as "absoluteExpiresAt", "d1"."revokedAt" as "revokedAt", "d1"."revokedReason" as "revokedReason", "d1"."ip" as "ip", "d1"."userAgent" as "userAgent" from "refresh_tokens" as "d1" where "d0"."id" = "d1"."userId") as "t") as "refreshTokens", (select json_group_array(json_object('id', "id", 'userId', "userId", 'codeHash', "codeHash", 'createdAt', "createdAt", 'usedAt', "usedAt")) as "r" from (select "d1"."id" as "id", "d1"."userId" as "userId", "d1"."codeHash" as "codeHash", "d1"."createdAt" as "createdAt", "d1"."usedAt" as "usedAt" from "recovery_codes" as "d1" where "d0"."id" = "d1"."userId") as "t") as "recoveryCodes", (select json_group_array(json_object('postId', "postId", 'userId', "userId", 'createdAt', "createdAt")) as "r" from (select "d1"."postId" as "postId", "d1"."userId" as "userId", "d1"."createdAt" as "createdAt" from "mentions" as "d1" where "d0"."id" = "d1"."userId") as "t") as "mentions"
from "users" as "d0"
```

**Find by primary key**: One row of users, through the relational query API.

```ts
db.query.users.findFirst({ where: { id: 'id' } })
```

```sql
select "d0"."id" as "id", "d0"."username" as "username", "d0"."usernameKey" as "usernameKey", "d0"."fullName" as "fullName", "d0"."email" as "email", "d0"."password" as "password", "d0"."profileImg" as "profileImg", "d0"."coverImg" as "coverImg", "d0"."bio" as "bio", "d0"."link" as "link", "d0"."totpSecret" as "totpSecret", "d0"."totpEnabledAt" as "totpEnabledAt", "d0"."totpLastCounter" as "totpLastCounter", "d0"."totpFailedCount" as "totpFailedCount", "d0"."totpLockedUntil" as "totpLockedUntil", "d0"."createdAt" as "createdAt", "d0"."updatedAt" as "updatedAt"
from "users" as "d0"
where "d0"."id" = ?
limit ?
-- params: ["id",1]
```

**Insert**: Adds a row to users, giving the columns that have no default.

```ts
db.insert(users).values({
  username: 'username',
  usernameKey: 'usernameKey',
  fullName: 'fullName',
  email: 'email',
  password: 'password',
  updatedAt: 'updatedAt',
})
```

> drizzle-orm could not build its SQL: value.toISOString is not a function

**Update**: Changes a row of users, found by its primary key.

```ts
db.update(users).set({ username: 'username' }).where(eq(users.id, 'id'))
```

```sql
update "users"
set "username" = ?, "updatedAt" = ?
where "users"."id" = ?
-- params: ["username","2026-01-01T00:00:00.000+00:00","id"]
```

**Delete**: Deletes a row of users, found by its primary key.

```ts
db.delete(users).where(eq(users.id, 'id'))
```

```sql
delete from "users"
where "users"."id" = ?
-- params: ["id"]
```

</details>

<a id="table-recoveryCodes"></a>

### recoveryCodes

Table `recovery_codes`.

![recoveryCodes and the tables it relates to](tables/recoveryCodes.svg)

| Column      | Type          | Constraints                         | Default         | Description                                           |
| ----------- | ------------- | ----------------------------------- | --------------- | ----------------------------------------------------- |
| `id`        | `text`        | PK NOT NULL                         | `.$defaultFn()` | リカバリーコード ID                                   |
| `userId`    | `text`        | NOT NULL → [users.id](#table-users) |                 | ユーザー ID                                           |
| `codeHash`  | `text`        | NOT NULL                            |                 | コードの SHA-256（16 進）。コードそのものは保存しない |
| `createdAt` | `utcDateTime` | NOT NULL                            | `.$defaultFn()` | 作った日時                                            |
| `usedAt`    | `utcDateTime` | NULL                                |                 | 使った日時（まだ使っていなければ null）               |

#### Definition

```sql
CREATE TABLE `recovery_codes` (
	`id` text PRIMARY KEY,
	`userId` text NOT NULL,
	`codeHash` text NOT NULL,
	`createdAt` datetime NOT NULL,
	`usedAt` datetime,
	CONSTRAINT `recovery_codes_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE UNIQUE INDEX `recovery_codes_codeHash_key` ON `recovery_codes` (`codeHash`);

CREATE INDEX `recovery_codes_userId_idx` ON `recovery_codes` (`userId`);
```

#### Indexes

- UNIQUE `codeHash`
- INDEX `userId`

#### References

- `userId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of recoveryCodes.

```ts
db.select().from(recoveryCodes)
```

```sql
select "id", "userId", "codeHash", "createdAt", "usedAt"
from "recovery_codes"
```

**Count**: How many rows recoveryCodes has.

```ts
db.select({ count: count() }).from(recoveryCodes)
```

```sql
select count(*)
from "recovery_codes"
```

**Find many with relations**: The rows of recoveryCodes with what they relate to, through the relational query API.

```ts
db.query.recoveryCodes.findMany({ with: { user: true } })
```

```sql
select "d0"."id" as "id", "d0"."userId" as "userId", "d0"."codeHash" as "codeHash", "d0"."createdAt" as "createdAt", "d0"."usedAt" as "usedAt", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."userId" = "d1"."id" limit ?) as "t") as "user"
from "recovery_codes" as "d0"
-- params: [1]
```

**Find by primary key**: One row of recoveryCodes, through the relational query API.

```ts
db.query.recoveryCodes.findFirst({ where: { id: 'id' } })
```

```sql
select "d0"."id" as "id", "d0"."userId" as "userId", "d0"."codeHash" as "codeHash", "d0"."createdAt" as "createdAt", "d0"."usedAt" as "usedAt"
from "recovery_codes" as "d0"
where "d0"."id" = ?
limit ?
-- params: ["id",1]
```

**Insert**: Adds a row to recoveryCodes, giving the columns that have no default.

```ts
db.insert(recoveryCodes).values({ userId: 'userId', codeHash: 'codeHash' })
```

```sql
insert into "recovery_codes" ("id", "userId", "codeHash", "createdAt", "usedAt")
values (?, ?, ?, ?, null)
-- params: ["a3zlcfqwha1jfl7z8mtleoga","userId","codeHash","2026-01-01T00:00:00.000+00:00"]
```

**Update**: Changes a row of recoveryCodes, found by its primary key.

```ts
db.update(recoveryCodes).set({ userId: 'userId' }).where(eq(recoveryCodes.id, 'id'))
```

```sql
update "recovery_codes"
set "userId" = ?
where "recovery_codes"."id" = ?
-- params: ["userId","id"]
```

**Delete**: Deletes a row of recoveryCodes, found by its primary key.

```ts
db.delete(recoveryCodes).where(eq(recoveryCodes.id, 'id'))
```

```sql
delete from "recovery_codes"
where "recovery_codes"."id" = ?
-- params: ["id"]
```

</details>

<a id="table-refreshTokens"></a>

### refreshTokens

Table `refresh_tokens`.

![refreshTokens and the tables it relates to](tables/refreshTokens.svg)

| Column              | Type          | Constraints                         | Default         | Description                                                                                             |
| ------------------- | ------------- | ----------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------- |
| `id`                | `text`        | PK NOT NULL                         | `.$defaultFn()` | 系列 ID（ログインした端末ごと。リフレッシュトークンの fam クレーム）                                    |
| `userId`            | `text`        | NOT NULL → [users.id](#table-users) |                 | ユーザー ID                                                                                             |
| `currentJti`        | `text`        | NOT NULL                            |                 | 今有効なリフレッシュトークンの ID（jti）。リフレッシュのたびに新しくする                                |
| `previousJti`       | `text`        | NULL                                |                 | 1 つ前のリフレッシュトークンの ID。同時に届いたリクエストのために、入れ替えから少しの間だけ許す         |
| `rotatedAt`         | `utcDateTime` | NULL                                |                 | 最後に jti を入れ替えた日時                                                                             |
| `createdAt`         | `utcDateTime` | NOT NULL                            | `.$defaultFn()` | ログインした日時                                                                                        |
| `lastUsedAt`        | `utcDateTime` | NOT NULL                            |                 | 最後にリフレッシュした日時                                                                              |
| `expiresAt`         | `utcDateTime` | NOT NULL                            |                 | 有効期限（最後のリフレッシュから 30 日）                                                                |
| `absoluteExpiresAt` | `utcDateTime` | NOT NULL                            |                 | ログインからの有効期限の上限（90 日）                                                                   |
| `revokedAt`         | `utcDateTime` | NULL                                |                 | 取り消した日時（有効なら null）                                                                         |
| `revokedReason`     | `text`        | NULL                                |                 | 取り消した理由（logout / logout_all / remote_logout / password_change / device_limit / reuse_detected） |
| `ip`                | `text`        | NULL                                |                 | 最後に使った IP アドレス                                                                                |
| `userAgent`         | `text`        | NULL                                |                 | 最後に使ったブラウザ（User-Agent）                                                                      |

#### Definition

```sql
CREATE TABLE `refresh_tokens` (
	`id` text PRIMARY KEY,
	`userId` text NOT NULL,
	`currentJti` text NOT NULL,
	`previousJti` text,
	`rotatedAt` datetime,
	`createdAt` datetime NOT NULL,
	`lastUsedAt` datetime NOT NULL,
	`expiresAt` datetime NOT NULL,
	`absoluteExpiresAt` datetime NOT NULL,
	`revokedAt` datetime,
	`revokedReason` text,
	`ip` text,
	`userAgent` text,
	CONSTRAINT `refresh_tokens_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX `refresh_tokens_userId_revokedAt_idx` ON `refresh_tokens` (`userId`,`revokedAt`);
```

#### Indexes

- INDEX `userId`, `revokedAt`

#### References

- `userId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of refreshTokens.

```ts
db.select().from(refreshTokens)
```

```sql
select "id", "userId", "currentJti", "previousJti", "rotatedAt", "createdAt", "lastUsedAt", "expiresAt", "absoluteExpiresAt", "revokedAt", "revokedReason", "ip", "userAgent"
from "refresh_tokens"
```

**Count**: How many rows refreshTokens has.

```ts
db.select({ count: count() }).from(refreshTokens)
```

```sql
select count(*)
from "refresh_tokens"
```

**Find many with relations**: The rows of refreshTokens with what they relate to, through the relational query API.

```ts
db.query.refreshTokens.findMany({ with: { user: true } })
```

```sql
select "d0"."id" as "id", "d0"."userId" as "userId", "d0"."currentJti" as "currentJti", "d0"."previousJti" as "previousJti", "d0"."rotatedAt" as "rotatedAt", "d0"."createdAt" as "createdAt", "d0"."lastUsedAt" as "lastUsedAt", "d0"."expiresAt" as "expiresAt", "d0"."absoluteExpiresAt" as "absoluteExpiresAt", "d0"."revokedAt" as "revokedAt", "d0"."revokedReason" as "revokedReason", "d0"."ip" as "ip", "d0"."userAgent" as "userAgent", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."userId" = "d1"."id" limit ?) as "t") as "user"
from "refresh_tokens" as "d0"
-- params: [1]
```

**Find by primary key**: One row of refreshTokens, through the relational query API.

```ts
db.query.refreshTokens.findFirst({ where: { id: 'id' } })
```

```sql
select "d0"."id" as "id", "d0"."userId" as "userId", "d0"."currentJti" as "currentJti", "d0"."previousJti" as "previousJti", "d0"."rotatedAt" as "rotatedAt", "d0"."createdAt" as "createdAt", "d0"."lastUsedAt" as "lastUsedAt", "d0"."expiresAt" as "expiresAt", "d0"."absoluteExpiresAt" as "absoluteExpiresAt", "d0"."revokedAt" as "revokedAt", "d0"."revokedReason" as "revokedReason", "d0"."ip" as "ip", "d0"."userAgent" as "userAgent"
from "refresh_tokens" as "d0"
where "d0"."id" = ?
limit ?
-- params: ["id",1]
```

**Insert**: Adds a row to refreshTokens, giving the columns that have no default.

```ts
db.insert(refreshTokens).values({
  userId: 'userId',
  currentJti: 'currentJti',
  lastUsedAt: 'lastUsedAt',
  expiresAt: 'expiresAt',
  absoluteExpiresAt: 'absoluteExpiresAt',
})
```

> drizzle-orm could not build its SQL: value.toISOString is not a function

**Update**: Changes a row of refreshTokens, found by its primary key.

```ts
db.update(refreshTokens).set({ userId: 'userId' }).where(eq(refreshTokens.id, 'id'))
```

```sql
update "refresh_tokens"
set "userId" = ?
where "refresh_tokens"."id" = ?
-- params: ["userId","id"]
```

**Delete**: Deletes a row of refreshTokens, found by its primary key.

```ts
db.delete(refreshTokens).where(eq(refreshTokens.id, 'id'))
```

```sql
delete from "refresh_tokens"
where "refresh_tokens"."id" = ?
-- params: ["id"]
```

</details>

<a id="table-posts"></a>

### posts

![posts and the tables it relates to](tables/posts.svg)

| Column      | Type          | Constraints                         | Default         | Description |
| ----------- | ------------- | ----------------------------------- | --------------- | ----------- |
| `id`        | `text`        | PK NOT NULL                         | `.$defaultFn()` | 投稿 ID     |
| `text`      | `text`        | NULL                                |                 | 本文        |
| `img`       | `text`        | NULL                                |                 | 画像のキー  |
| `authorId`  | `text`        | NOT NULL → [users.id](#table-users) |                 | 投稿者 ID   |
| `createdAt` | `utcDateTime` | NOT NULL                            | `.$defaultFn()` | 作成日時    |
| `updatedAt` | `utcDateTime` | NOT NULL                            | `.$onUpdate()`  | 更新日時    |

#### Definition

```sql
CREATE TABLE `posts` (
	`id` text PRIMARY KEY,
	`text` text,
	`img` text,
	`authorId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	`updatedAt` datetime NOT NULL,
	CONSTRAINT `posts_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX `posts_createdAt_idx` ON `posts` (`createdAt`);

CREATE INDEX `posts_authorId_createdAt_idx` ON `posts` (`authorId`,`createdAt`);
```

#### Indexes

- INDEX `createdAt`
- INDEX `authorId`, `createdAt`

#### References

- `authorId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)

#### Referenced by

- `id` → [reposts.postId](#table-reposts) (one to many, on delete cascade, on update cascade)
- `id` → [likes.postId](#table-likes) (one to many, on delete cascade, on update cascade)
- `id` → [bookmarks.postId](#table-bookmarks) (one to many, on delete cascade, on update cascade)
- `id` → [comments.postId](#table-comments) (one to many, on delete cascade, on update cascade)
- `id` → [mentions.postId](#table-mentions) (one to many, on delete cascade, on update cascade)
- `id` → [notifications.postId](#table-notifications) (one to many, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of posts.

```ts
db.select().from(posts)
```

```sql
select "id", "text", "img", "authorId", "createdAt", "updatedAt"
from "posts"
```

**Count**: How many rows posts has.

```ts
db.select({ count: count() }).from(posts)
```

```sql
select count(*)
from "posts"
```

**Find many with relations**: The rows of posts with what they relate to, through the relational query API.

```ts
db.query.posts.findMany({
  with: {
    author: true,
    reposts: true,
    likes: true,
    bookmarks: true,
    comments: true,
    mentions: true,
    notifications: true,
  },
})
```

```sql
select "d0"."id" as "id", "d0"."text" as "text", "d0"."img" as "img", "d0"."authorId" as "authorId", "d0"."createdAt" as "createdAt", "d0"."updatedAt" as "updatedAt", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."authorId" = "d1"."id" limit ?) as "t") as "author", (select json_group_array(json_object('userId', "userId", 'postId', "postId", 'createdAt', "createdAt")) as "r" from (select "d1"."userId" as "userId", "d1"."postId" as "postId", "d1"."createdAt" as "createdAt" from "reposts" as "d1" where "d0"."id" = "d1"."postId") as "t") as "reposts", (select json_group_array(json_object('userId', "userId", 'postId', "postId", 'createdAt', "createdAt")) as "r" from (select "d1"."userId" as "userId", "d1"."postId" as "postId", "d1"."createdAt" as "createdAt" from "likes" as "d1" where "d0"."id" = "d1"."postId") as "t") as "likes", (select json_group_array(json_object('userId', "userId", 'postId', "postId", 'createdAt', "createdAt")) as "r" from (select "d1"."userId" as "userId", "d1"."postId" as "postId", "d1"."createdAt" as "createdAt" from "bookmarks" as "d1" where "d0"."id" = "d1"."postId") as "t") as "bookmarks", (select json_group_array(json_object('id', "id", 'text', "text", 'postId', "postId", 'authorId', "authorId", 'createdAt', "createdAt")) as "r" from (select "d1"."id" as "id", "d1"."text" as "text", "d1"."postId" as "postId", "d1"."authorId" as "authorId", "d1"."createdAt" as "createdAt" from "comments" as "d1" where "d0"."id" = "d1"."postId") as "t") as "comments", (select json_group_array(json_object('postId', "postId", 'userId', "userId", 'createdAt', "createdAt")) as "r" from (select "d1"."postId" as "postId", "d1"."userId" as "userId", "d1"."createdAt" as "createdAt" from "mentions" as "d1" where "d0"."id" = "d1"."postId") as "t") as "mentions", (select json_group_array(json_object('id', "id", 'type', "type", 'read', "read", 'fromId', "fromId", 'toId', "toId", 'postId', "postId", 'createdAt', "createdAt")) as "r" from (select "d1"."id" as "id", "d1"."type" as "type", "d1"."read" as "read", "d1"."fromId" as "fromId", "d1"."toId" as "toId", "d1"."postId" as "postId", "d1"."createdAt" as "createdAt" from "notifications" as "d1" where "d0"."id" = "d1"."postId") as "t") as "notifications"
from "posts" as "d0"
-- params: [1]
```

**Find by primary key**: One row of posts, through the relational query API.

```ts
db.query.posts.findFirst({ where: { id: 'id' } })
```

```sql
select "d0"."id" as "id", "d0"."text" as "text", "d0"."img" as "img", "d0"."authorId" as "authorId", "d0"."createdAt" as "createdAt", "d0"."updatedAt" as "updatedAt"
from "posts" as "d0"
where "d0"."id" = ?
limit ?
-- params: ["id",1]
```

**Insert**: Adds a row to posts, giving the columns that have no default.

```ts
db.insert(posts).values({ authorId: 'authorId', updatedAt: 'updatedAt' })
```

> drizzle-orm could not build its SQL: value.toISOString is not a function

**Update**: Changes a row of posts, found by its primary key.

```ts
db.update(posts).set({ text: 'text' }).where(eq(posts.id, 'id'))
```

```sql
update "posts"
set "text" = ?, "updatedAt" = ?
where "posts"."id" = ?
-- params: ["text","2026-01-01T00:00:00.000+00:00","id"]
```

**Delete**: Deletes a row of posts, found by its primary key.

```ts
db.delete(posts).where(eq(posts.id, 'id'))
```

```sql
delete from "posts"
where "posts"."id" = ?
-- params: ["id"]
```

</details>

<a id="table-follows"></a>

### follows

![follows and the tables it relates to](tables/follows.svg)

| Column        | Type          | Constraints                            | Default         | Description      |
| ------------- | ------------- | -------------------------------------- | --------------- | ---------------- |
| `followerId`  | `text`        | PK NOT NULL → [users.id](#table-users) |                 | フォローする側   |
| `followingId` | `text`        | PK NOT NULL → [users.id](#table-users) |                 | フォローされる側 |
| `createdAt`   | `utcDateTime` | NOT NULL                               | `.$defaultFn()` | 作成日時         |

#### Definition

```sql
CREATE TABLE `follows` (
	`followerId` text NOT NULL,
	`followingId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `follows_pkey` PRIMARY KEY(`followerId`, `followingId`),
	CONSTRAINT `follows_followerId_fkey` FOREIGN KEY (`followerId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `follows_followingId_fkey` FOREIGN KEY (`followingId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX `follows_followerId_createdAt_idx` ON `follows` (`followerId`,`createdAt`);

CREATE INDEX `follows_followingId_createdAt_idx` ON `follows` (`followingId`,`createdAt`);
```

#### Indexes

- PRIMARY KEY `followerId`, `followingId`
- INDEX `followerId`, `createdAt`
- INDEX `followingId`, `createdAt`

#### References

- `followerId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)
- `followingId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of follows.

```ts
db.select().from(follows)
```

```sql
select "followerId", "followingId", "createdAt"
from "follows"
```

**Count**: How many rows follows has.

```ts
db.select({ count: count() }).from(follows)
```

```sql
select count(*)
from "follows"
```

**Find many with relations**: The rows of follows with what they relate to, through the relational query API.

```ts
db.query.follows.findMany({ with: { follower: true, following: true } })
```

```sql
select "d0"."followerId" as "followerId", "d0"."followingId" as "followingId", "d0"."createdAt" as "createdAt", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."followerId" = "d1"."id" limit ?) as "t") as "follower", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."followingId" = "d1"."id" limit ?) as "t") as "following"
from "follows" as "d0"
-- params: [1,1]
```

**Find by primary key**: One row of follows, through the relational query API.

```ts
db.query.follows.findFirst({ where: { followerId: 'followerId', followingId: 'followingId' } })
```

```sql
select "d0"."followerId" as "followerId", "d0"."followingId" as "followingId", "d0"."createdAt" as "createdAt"
from "follows" as "d0"
where (("d0"."followerId" = ?) and ("d0"."followingId" = ?))
limit ?
-- params: ["followerId","followingId",1]
```

**Insert**: Adds a row to follows, giving the columns that have no default.

```ts
db.insert(follows).values({ followerId: 'followerId', followingId: 'followingId' })
```

```sql
insert into "follows" ("followerId", "followingId", "createdAt")
values (?, ?, ?)
-- params: ["followerId","followingId","2026-01-01T00:00:00.000+00:00"]
```

**Update**: Changes a row of follows, found by its primary key.

```ts
db.update(follows)
  .set({ createdAt: 'createdAt' })
  .where(and(eq(follows.followerId, 'followerId'), eq(follows.followingId, 'followingId')))
```

> drizzle-orm could not build its SQL: value.toISOString is not a function

**Delete**: Deletes a row of follows, found by its primary key.

```ts
db.delete(follows).where(
  and(eq(follows.followerId, 'followerId'), eq(follows.followingId, 'followingId')),
)
```

```sql
delete from "follows"
where (("follows"."followerId" = ?) and ("follows"."followingId" = ?))
-- params: ["followerId","followingId"]
```

</details>

<a id="table-reposts"></a>

### reposts

![reposts and the tables it relates to](tables/reposts.svg)

| Column      | Type          | Constraints                            | Default         | Description |
| ----------- | ------------- | -------------------------------------- | --------------- | ----------- |
| `userId`    | `text`        | PK NOT NULL → [users.id](#table-users) |                 | ユーザー ID |
| `postId`    | `text`        | PK NOT NULL → [posts.id](#table-posts) |                 | 投稿 ID     |
| `createdAt` | `utcDateTime` | NOT NULL                               | `.$defaultFn()` | 作成日時    |

#### Definition

```sql
CREATE TABLE `reposts` (
	`userId` text NOT NULL,
	`postId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `reposts_pkey` PRIMARY KEY(`userId`, `postId`),
	CONSTRAINT `reposts_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `reposts_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX `reposts_postId_idx` ON `reposts` (`postId`);
```

#### Indexes

- PRIMARY KEY `userId`, `postId`
- INDEX `postId`

#### References

- `userId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)
- `postId` → [posts.id](#table-posts) (many to one, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of reposts.

```ts
db.select().from(reposts)
```

```sql
select "userId", "postId", "createdAt"
from "reposts"
```

**Count**: How many rows reposts has.

```ts
db.select({ count: count() }).from(reposts)
```

```sql
select count(*)
from "reposts"
```

**Find many with relations**: The rows of reposts with what they relate to, through the relational query API.

```ts
db.query.reposts.findMany({ with: { user: true, post: true } })
```

```sql
select "d0"."userId" as "userId", "d0"."postId" as "postId", "d0"."createdAt" as "createdAt", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."userId" = "d1"."id" limit ?) as "t") as "user", (select json_object('id', "id", 'text', "text", 'img', "img", 'authorId', "authorId", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."text" as "text", "d1"."img" as "img", "d1"."authorId" as "authorId", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "posts" as "d1" where "d0"."postId" = "d1"."id" limit ?) as "t") as "post"
from "reposts" as "d0"
-- params: [1,1]
```

**Find by primary key**: One row of reposts, through the relational query API.

```ts
db.query.reposts.findFirst({ where: { userId: 'userId', postId: 'postId' } })
```

```sql
select "d0"."userId" as "userId", "d0"."postId" as "postId", "d0"."createdAt" as "createdAt"
from "reposts" as "d0"
where (("d0"."userId" = ?) and ("d0"."postId" = ?))
limit ?
-- params: ["userId","postId",1]
```

**Insert**: Adds a row to reposts, giving the columns that have no default.

```ts
db.insert(reposts).values({ userId: 'userId', postId: 'postId' })
```

```sql
insert into "reposts" ("userId", "postId", "createdAt")
values (?, ?, ?)
-- params: ["userId","postId","2026-01-01T00:00:00.000+00:00"]
```

**Update**: Changes a row of reposts, found by its primary key.

```ts
db.update(reposts)
  .set({ createdAt: 'createdAt' })
  .where(and(eq(reposts.userId, 'userId'), eq(reposts.postId, 'postId')))
```

> drizzle-orm could not build its SQL: value.toISOString is not a function

**Delete**: Deletes a row of reposts, found by its primary key.

```ts
db.delete(reposts).where(and(eq(reposts.userId, 'userId'), eq(reposts.postId, 'postId')))
```

```sql
delete from "reposts"
where (("reposts"."userId" = ?) and ("reposts"."postId" = ?))
-- params: ["userId","postId"]
```

</details>

<a id="table-likes"></a>

### likes

![likes and the tables it relates to](tables/likes.svg)

| Column      | Type          | Constraints                            | Default         | Description             |
| ----------- | ------------- | -------------------------------------- | --------------- | ----------------------- |
| `userId`    | `text`        | PK NOT NULL → [users.id](#table-users) |                 | いいねしたユーザーの ID |
| `postId`    | `text`        | PK NOT NULL → [posts.id](#table-posts) |                 | いいねされた投稿の ID   |
| `createdAt` | `utcDateTime` | NOT NULL                               | `.$defaultFn()` | 作成日時                |

#### Definition

```sql
CREATE TABLE `likes` (
	`userId` text NOT NULL,
	`postId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `likes_pkey` PRIMARY KEY(`userId`, `postId`),
	CONSTRAINT `likes_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `likes_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX `likes_postId_idx` ON `likes` (`postId`);
```

#### Indexes

- PRIMARY KEY `userId`, `postId`
- INDEX `postId`

#### References

- `userId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)
- `postId` → [posts.id](#table-posts) (many to one, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of likes.

```ts
db.select().from(likes)
```

```sql
select "userId", "postId", "createdAt"
from "likes"
```

**Count**: How many rows likes has.

```ts
db.select({ count: count() }).from(likes)
```

```sql
select count(*)
from "likes"
```

**Find many with relations**: The rows of likes with what they relate to, through the relational query API.

```ts
db.query.likes.findMany({ with: { user: true, post: true } })
```

```sql
select "d0"."userId" as "userId", "d0"."postId" as "postId", "d0"."createdAt" as "createdAt", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."userId" = "d1"."id" limit ?) as "t") as "user", (select json_object('id', "id", 'text', "text", 'img', "img", 'authorId', "authorId", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."text" as "text", "d1"."img" as "img", "d1"."authorId" as "authorId", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "posts" as "d1" where "d0"."postId" = "d1"."id" limit ?) as "t") as "post"
from "likes" as "d0"
-- params: [1,1]
```

**Find by primary key**: One row of likes, through the relational query API.

```ts
db.query.likes.findFirst({ where: { userId: 'userId', postId: 'postId' } })
```

```sql
select "d0"."userId" as "userId", "d0"."postId" as "postId", "d0"."createdAt" as "createdAt"
from "likes" as "d0"
where (("d0"."userId" = ?) and ("d0"."postId" = ?))
limit ?
-- params: ["userId","postId",1]
```

**Insert**: Adds a row to likes, giving the columns that have no default.

```ts
db.insert(likes).values({ userId: 'userId', postId: 'postId' })
```

```sql
insert into "likes" ("userId", "postId", "createdAt")
values (?, ?, ?)
-- params: ["userId","postId","2026-01-01T00:00:00.000+00:00"]
```

**Update**: Changes a row of likes, found by its primary key.

```ts
db.update(likes)
  .set({ createdAt: 'createdAt' })
  .where(and(eq(likes.userId, 'userId'), eq(likes.postId, 'postId')))
```

> drizzle-orm could not build its SQL: value.toISOString is not a function

**Delete**: Deletes a row of likes, found by its primary key.

```ts
db.delete(likes).where(and(eq(likes.userId, 'userId'), eq(likes.postId, 'postId')))
```

```sql
delete from "likes"
where (("likes"."userId" = ?) and ("likes"."postId" = ?))
-- params: ["userId","postId"]
```

</details>

<a id="table-bookmarks"></a>

### bookmarks

![bookmarks and the tables it relates to](tables/bookmarks.svg)

| Column      | Type          | Constraints                            | Default         | Description                   |
| ----------- | ------------- | -------------------------------------- | --------------- | ----------------------------- |
| `userId`    | `text`        | PK NOT NULL → [users.id](#table-users) |                 | ブックマークしたユーザーの ID |
| `postId`    | `text`        | PK NOT NULL → [posts.id](#table-posts) |                 | ブックマークされた投稿の ID   |
| `createdAt` | `utcDateTime` | NOT NULL                               | `.$defaultFn()` | 作成日時                      |

#### Definition

```sql
CREATE TABLE `bookmarks` (
	`userId` text NOT NULL,
	`postId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `bookmarks_pkey` PRIMARY KEY(`userId`, `postId`),
	CONSTRAINT `bookmarks_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `bookmarks_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX `bookmarks_userId_createdAt_idx` ON `bookmarks` (`userId`,`createdAt`);

CREATE INDEX `bookmarks_postId_idx` ON `bookmarks` (`postId`);
```

#### Indexes

- PRIMARY KEY `userId`, `postId`
- INDEX `userId`, `createdAt`
- INDEX `postId`

#### References

- `userId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)
- `postId` → [posts.id](#table-posts) (many to one, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of bookmarks.

```ts
db.select().from(bookmarks)
```

```sql
select "userId", "postId", "createdAt"
from "bookmarks"
```

**Count**: How many rows bookmarks has.

```ts
db.select({ count: count() }).from(bookmarks)
```

```sql
select count(*)
from "bookmarks"
```

**Find many with relations**: The rows of bookmarks with what they relate to, through the relational query API.

```ts
db.query.bookmarks.findMany({ with: { user: true, post: true } })
```

```sql
select "d0"."userId" as "userId", "d0"."postId" as "postId", "d0"."createdAt" as "createdAt", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."userId" = "d1"."id" limit ?) as "t") as "user", (select json_object('id', "id", 'text', "text", 'img', "img", 'authorId', "authorId", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."text" as "text", "d1"."img" as "img", "d1"."authorId" as "authorId", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "posts" as "d1" where "d0"."postId" = "d1"."id" limit ?) as "t") as "post"
from "bookmarks" as "d0"
-- params: [1,1]
```

**Find by primary key**: One row of bookmarks, through the relational query API.

```ts
db.query.bookmarks.findFirst({ where: { userId: 'userId', postId: 'postId' } })
```

```sql
select "d0"."userId" as "userId", "d0"."postId" as "postId", "d0"."createdAt" as "createdAt"
from "bookmarks" as "d0"
where (("d0"."userId" = ?) and ("d0"."postId" = ?))
limit ?
-- params: ["userId","postId",1]
```

**Insert**: Adds a row to bookmarks, giving the columns that have no default.

```ts
db.insert(bookmarks).values({ userId: 'userId', postId: 'postId' })
```

```sql
insert into "bookmarks" ("userId", "postId", "createdAt")
values (?, ?, ?)
-- params: ["userId","postId","2026-01-01T00:00:00.000+00:00"]
```

**Update**: Changes a row of bookmarks, found by its primary key.

```ts
db.update(bookmarks)
  .set({ createdAt: 'createdAt' })
  .where(and(eq(bookmarks.userId, 'userId'), eq(bookmarks.postId, 'postId')))
```

> drizzle-orm could not build its SQL: value.toISOString is not a function

**Delete**: Deletes a row of bookmarks, found by its primary key.

```ts
db.delete(bookmarks).where(and(eq(bookmarks.userId, 'userId'), eq(bookmarks.postId, 'postId')))
```

```sql
delete from "bookmarks"
where (("bookmarks"."userId" = ?) and ("bookmarks"."postId" = ?))
-- params: ["userId","postId"]
```

</details>

<a id="table-comments"></a>

### comments

![comments and the tables it relates to](tables/comments.svg)

| Column      | Type          | Constraints                         | Default         | Description                   |
| ----------- | ------------- | ----------------------------------- | --------------- | ----------------------------- |
| `id`        | `text`        | PK NOT NULL                         | `.$defaultFn()` | コメント ID                   |
| `text`      | `text`        | NOT NULL                            |                 | 本文                          |
| `postId`    | `text`        | NOT NULL → [posts.id](#table-posts) |                 | コメントされた投稿の ID       |
| `authorId`  | `text`        | NOT NULL → [users.id](#table-users) |                 | コメントを書いたユーザーの ID |
| `createdAt` | `utcDateTime` | NOT NULL                            | `.$defaultFn()` | 作成日時                      |

#### Definition

```sql
CREATE TABLE `comments` (
	`id` text PRIMARY KEY,
	`text` text NOT NULL,
	`postId` text NOT NULL,
	`authorId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `comments_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `comments_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX `comments_postId_createdAt_idx` ON `comments` (`postId`,`createdAt`);

CREATE INDEX `comments_authorId_idx` ON `comments` (`authorId`);
```

#### Indexes

- INDEX `postId`, `createdAt`
- INDEX `authorId`

#### References

- `postId` → [posts.id](#table-posts) (many to one, on delete cascade, on update cascade)
- `authorId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of comments.

```ts
db.select().from(comments)
```

```sql
select "id", "text", "postId", "authorId", "createdAt"
from "comments"
```

**Count**: How many rows comments has.

```ts
db.select({ count: count() }).from(comments)
```

```sql
select count(*)
from "comments"
```

**Find many with relations**: The rows of comments with what they relate to, through the relational query API.

```ts
db.query.comments.findMany({ with: { post: true, author: true } })
```

```sql
select "d0"."id" as "id", "d0"."text" as "text", "d0"."postId" as "postId", "d0"."authorId" as "authorId", "d0"."createdAt" as "createdAt", (select json_object('id', "id", 'text', "text", 'img', "img", 'authorId', "authorId", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."text" as "text", "d1"."img" as "img", "d1"."authorId" as "authorId", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "posts" as "d1" where "d0"."postId" = "d1"."id" limit ?) as "t") as "post", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."authorId" = "d1"."id" limit ?) as "t") as "author"
from "comments" as "d0"
-- params: [1,1]
```

**Find by primary key**: One row of comments, through the relational query API.

```ts
db.query.comments.findFirst({ where: { id: 'id' } })
```

```sql
select "d0"."id" as "id", "d0"."text" as "text", "d0"."postId" as "postId", "d0"."authorId" as "authorId", "d0"."createdAt" as "createdAt"
from "comments" as "d0"
where "d0"."id" = ?
limit ?
-- params: ["id",1]
```

**Insert**: Adds a row to comments, giving the columns that have no default.

```ts
db.insert(comments).values({ text: 'text', postId: 'postId', authorId: 'authorId' })
```

```sql
insert into "comments" ("id", "text", "postId", "authorId", "createdAt")
values (?, ?, ?, ?, ?)
-- params: ["a1y072p1po5vvxfanj4cx2lp","text","postId","authorId","2026-01-01T00:00:00.000+00:00"]
```

**Update**: Changes a row of comments, found by its primary key.

```ts
db.update(comments).set({ text: 'text' }).where(eq(comments.id, 'id'))
```

```sql
update "comments"
set "text" = ?
where "comments"."id" = ?
-- params: ["text","id"]
```

**Delete**: Deletes a row of comments, found by its primary key.

```ts
db.delete(comments).where(eq(comments.id, 'id'))
```

```sql
delete from "comments"
where "comments"."id" = ?
-- params: ["id"]
```

</details>

<a id="table-mentions"></a>

### mentions

![mentions and the tables it relates to](tables/mentions.svg)

| Column      | Type          | Constraints                            | Default         | Description                   |
| ----------- | ------------- | -------------------------------------- | --------------- | ----------------------------- |
| `postId`    | `text`        | PK NOT NULL → [posts.id](#table-posts) |                 | 投稿 ID                       |
| `userId`    | `text`        | PK NOT NULL → [users.id](#table-users) |                 | メンションされたユーザーの ID |
| `createdAt` | `utcDateTime` | NOT NULL                               | `.$defaultFn()` | 作成日時                      |

#### Definition

```sql
CREATE TABLE `mentions` (
	`postId` text NOT NULL,
	`userId` text NOT NULL,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `mentions_pkey` PRIMARY KEY(`postId`, `userId`),
	CONSTRAINT `mentions_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `mentions_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX `mentions_userId_idx` ON `mentions` (`userId`);
```

#### Indexes

- PRIMARY KEY `postId`, `userId`
- INDEX `userId`

#### References

- `postId` → [posts.id](#table-posts) (many to one, on delete cascade, on update cascade)
- `userId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of mentions.

```ts
db.select().from(mentions)
```

```sql
select "postId", "userId", "createdAt"
from "mentions"
```

**Count**: How many rows mentions has.

```ts
db.select({ count: count() }).from(mentions)
```

```sql
select count(*)
from "mentions"
```

**Find many with relations**: The rows of mentions with what they relate to, through the relational query API.

```ts
db.query.mentions.findMany({ with: { post: true, user: true } })
```

```sql
select "d0"."postId" as "postId", "d0"."userId" as "userId", "d0"."createdAt" as "createdAt", (select json_object('id', "id", 'text', "text", 'img', "img", 'authorId', "authorId", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."text" as "text", "d1"."img" as "img", "d1"."authorId" as "authorId", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "posts" as "d1" where "d0"."postId" = "d1"."id" limit ?) as "t") as "post", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."userId" = "d1"."id" limit ?) as "t") as "user"
from "mentions" as "d0"
-- params: [1,1]
```

**Find by primary key**: One row of mentions, through the relational query API.

```ts
db.query.mentions.findFirst({ where: { postId: 'postId', userId: 'userId' } })
```

```sql
select "d0"."postId" as "postId", "d0"."userId" as "userId", "d0"."createdAt" as "createdAt"
from "mentions" as "d0"
where (("d0"."postId" = ?) and ("d0"."userId" = ?))
limit ?
-- params: ["postId","userId",1]
```

**Insert**: Adds a row to mentions, giving the columns that have no default.

```ts
db.insert(mentions).values({ postId: 'postId', userId: 'userId' })
```

```sql
insert into "mentions" ("postId", "userId", "createdAt")
values (?, ?, ?)
-- params: ["postId","userId","2026-01-01T00:00:00.000+00:00"]
```

**Update**: Changes a row of mentions, found by its primary key.

```ts
db.update(mentions)
  .set({ createdAt: 'createdAt' })
  .where(and(eq(mentions.postId, 'postId'), eq(mentions.userId, 'userId')))
```

> drizzle-orm could not build its SQL: value.toISOString is not a function

**Delete**: Deletes a row of mentions, found by its primary key.

```ts
db.delete(mentions).where(and(eq(mentions.postId, 'postId'), eq(mentions.userId, 'userId')))
```

```sql
delete from "mentions"
where (("mentions"."postId" = ?) and ("mentions"."userId" = ?))
-- params: ["postId","userId"]
```

</details>

<a id="table-notifications"></a>

### notifications

![notifications and the tables it relates to](tables/notifications.svg)

| Column      | Type          | Constraints                         | Default           | Description                                                                      |
| ----------- | ------------- | ----------------------------------- | ----------------- | -------------------------------------------------------------------------------- |
| `id`        | `text`        | PK NOT NULL                         | `.$defaultFn()`   | 通知 ID                                                                          |
| `type`      | `text`        | NOT NULL                            |                   | 種類                                                                             |
| `read`      | `integer`     | NOT NULL                            | `.default(false)` | 既読フラグ                                                                       |
| `fromId`    | `text`        | NOT NULL → [users.id](#table-users) |                   | 通知を発生させたユーザーの ID                                                    |
| `toId`      | `text`        | NOT NULL → [users.id](#table-users) |                   | 通知先ユーザーの ID                                                              |
| `postId`    | `text`        | NULL → [posts.id](#table-posts)     |                   | 通知のもとになった投稿の ID（mention / like / comment のとき。follow では null） |
| `createdAt` | `utcDateTime` | NOT NULL                            | `.$defaultFn()`   | 作成日時                                                                         |

#### Definition

```sql
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	`fromId` text NOT NULL,
	`toId` text NOT NULL,
	`postId` text,
	`createdAt` datetime NOT NULL,
	CONSTRAINT `notifications_fromId_fkey` FOREIGN KEY (`fromId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `notifications_toId_fkey` FOREIGN KEY (`toId`) REFERENCES `users`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
	CONSTRAINT `notifications_postId_fkey` FOREIGN KEY (`postId`) REFERENCES `posts`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX `notifications_toId_createdAt_idx` ON `notifications` (`toId`,`createdAt`);

CREATE UNIQUE INDEX `notifications_fromId_toId_type_postId_key` ON `notifications` (`fromId`,`toId`,`type`,`postId`);
```

#### Indexes

- INDEX `toId`, `createdAt`
- UNIQUE `fromId`, `toId`, `type`, `postId`

#### References

- `fromId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)
- `toId` → [users.id](#table-users) (many to one, on delete cascade, on update cascade)
- `postId` → [posts.id](#table-posts) (many to one, on delete cascade, on update cascade)

<details>
<summary>Queries and their SQL</summary>

**Select**: Every row of notifications.

```ts
db.select().from(notifications)
```

```sql
select "id", "type", "read", "fromId", "toId", "postId", "createdAt"
from "notifications"
```

**Count**: How many rows notifications has.

```ts
db.select({ count: count() }).from(notifications)
```

```sql
select count(*)
from "notifications"
```

**Find many with relations**: The rows of notifications with what they relate to, through the relational query API.

```ts
db.query.notifications.findMany({ with: { from: true, to: true, post: true } })
```

```sql
select "d0"."id" as "id", "d0"."type" as "type", "d0"."read" as "read", "d0"."fromId" as "fromId", "d0"."toId" as "toId", "d0"."postId" as "postId", "d0"."createdAt" as "createdAt", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."fromId" = "d1"."id" limit ?) as "t") as "from", (select json_object('id', "id", 'username', "username", 'usernameKey', "usernameKey", 'fullName', "fullName", 'email', "email", 'password', "password", 'profileImg', "profileImg", 'coverImg', "coverImg", 'bio', "bio", 'link', "link", 'totpSecret', "totpSecret", 'totpEnabledAt', "totpEnabledAt", 'totpLastCounter', "totpLastCounter", 'totpFailedCount', "totpFailedCount", 'totpLockedUntil', "totpLockedUntil", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."username" as "username", "d1"."usernameKey" as "usernameKey", "d1"."fullName" as "fullName", "d1"."email" as "email", "d1"."password" as "password", "d1"."profileImg" as "profileImg", "d1"."coverImg" as "coverImg", "d1"."bio" as "bio", "d1"."link" as "link", "d1"."totpSecret" as "totpSecret", "d1"."totpEnabledAt" as "totpEnabledAt", "d1"."totpLastCounter" as "totpLastCounter", "d1"."totpFailedCount" as "totpFailedCount", "d1"."totpLockedUntil" as "totpLockedUntil", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "users" as "d1" where "d0"."toId" = "d1"."id" limit ?) as "t") as "to", (select json_object('id', "id", 'text', "text", 'img', "img", 'authorId', "authorId", 'createdAt', "createdAt", 'updatedAt', "updatedAt") as "r" from (select "d1"."id" as "id", "d1"."text" as "text", "d1"."img" as "img", "d1"."authorId" as "authorId", "d1"."createdAt" as "createdAt", "d1"."updatedAt" as "updatedAt" from "posts" as "d1" where "d0"."postId" = "d1"."id" limit ?) as "t") as "post"
from "notifications" as "d0"
-- params: [1,1,1]
```

**Find by primary key**: One row of notifications, through the relational query API.

```ts
db.query.notifications.findFirst({ where: { id: 'id' } })
```

```sql
select "d0"."id" as "id", "d0"."type" as "type", "d0"."read" as "read", "d0"."fromId" as "fromId", "d0"."toId" as "toId", "d0"."postId" as "postId", "d0"."createdAt" as "createdAt"
from "notifications" as "d0"
where "d0"."id" = ?
limit ?
-- params: ["id",1]
```

**Insert**: Adds a row to notifications, giving the columns that have no default.

```ts
db.insert(notifications).values({ type: 'type', fromId: 'fromId', toId: 'toId' })
```

```sql
insert into "notifications" ("id", "type", "read", "fromId", "toId", "postId", "createdAt")
values (?, ?, ?, ?, ?, null, ?)
-- params: ["aztu2jec31atwp87vvqkkfnw","type",0,"fromId","toId","2026-01-01T00:00:00.000+00:00"]
```

**Update**: Changes a row of notifications, found by its primary key.

```ts
db.update(notifications).set({ type: 'type' }).where(eq(notifications.id, 'id'))
```

```sql
update "notifications"
set "type" = ?
where "notifications"."id" = ?
-- params: ["type","id"]
```

**Delete**: Deletes a row of notifications, found by its primary key.

```ts
db.delete(notifications).where(eq(notifications.id, 'id'))
```

```sql
delete from "notifications"
where "notifications"."id" = ?
-- params: ["id"]
```

</details>
