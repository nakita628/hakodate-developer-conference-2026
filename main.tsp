import "@typespec/http";
import "@typespec/openapi";

using Http;
using OpenAPI;

@service(#{ title: "x API" })
@useAuth(SessionCookieAuth)
@info(#{ version: "1.0.0" })
namespace XApi;

/**
 * ログインで発行するアクセストークン（JWT、15 分）の Cookie（`__Host-access`、HttpOnly）。ブラウザが自動で送る。
 * 期限が切れたら、auth ミドルウェアがリフレッシュトークン（`__Host-refresh`、30 日）で両方を出し直す。
 * 検証は `src/api/middleware` の auth が行う。公開する op は `@useAuth(NoAuth)` で外す。
 */
model SessionCookieAuth is ApiKeyAuth<ApiKeyLocation.cookie, "__Host-access">;

alias dateTimeTransform = "z.date().transform((date) => date.toISOString())";

/** 2 段階目のコードを、6 桁のコード（totp）かリカバリーコード（recovery）かに見分ける。 */
alias secondFactorCodeTransform = "z.string().regex(/^([0-9]{6}|[A-Za-z2-7]{4}(-?[A-Za-z2-7]{4}){3})$/, { error: '6 桁のコードか、リカバリーコードを入力してください' }).max(19).transform((code) => (/^[0-9]{6}$/.test(code) ? { kind: 'totp' as const, code } : { kind: 'recovery' as const, code }))";

/**
 * 次のページを取るためのカーソル。前のレスポンスの `nextCursor` をそのまま渡す（中身は見ない前提）。
 * 省略すると先頭から返す。形は「最後の行の日時（UTC、ミリ秒まで）_ID」。形が違えば入口で 422 にする。
 */
@pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}\\+00:00_[a-z0-9]+$")
@maxLength(200)
@extension("x-brand", "Cursor")
scalar cursor extends string;

/**
 * bcrypt は先頭の 72 バイトしか見ないので、UTF-8 で 72 バイトを超えるパスワードは受け付けない
 * （日本語などの多バイト文字だと、72 文字以内でも 72 バイトを超えることがある）。
 */
alias passwordBytesRefine = ".refine((value) => new TextEncoder().encode(value).length <= 72, { message: 'パスワードが長すぎます（日本語などは 1 文字で 3 バイトとして数えます）' })";

/**
 * 1 つの投稿に書けるメンション（`@ユーザー名`）は 10 人まで。同じユーザーは 1 人と数え、大文字・小文字は区別しない。
 * 実在しないユーザー名も数える（実在するかは DB を見ないと分からないので、入口では書かれた数で弾く）。
 * D1 は 1 つのクエリに渡せるパラメータが 100 個までなので、メンションと通知をまとめて挿入できる数に抑える。
 * 読み方は `src/api/domain/post.ts` の parseMentions と同じにそろえる。
 */
alias mentionLimitRefine = ".refine((value) => new Set(Array.from(value.matchAll(/(?<![A-Za-z0-9_@/.])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/gu), (match) => (match[1] ?? '').toLowerCase())).size <= 10, { message: 'メンションは 10 人までにしてください' })";

/**
 * 1 ページあたりの件数（1〜50）。既定は 20。ほかの数値と取り違えないよう brand を付ける。
 * D1 は 1 つのクエリに渡せるパラメータが 100 個までなので、投稿 ID を一覧で渡すクエリが
 * それを超えないよう上限を 50 にする。
 */
@minValue(1)
@maxValue(50)
@extension("x-coerce", true)
@extension("x-prefault", 20)
@extension("x-brand", "Rows")
scalar rows extends int32;

/**
 * 画像アップロード共通の検証（`z.file()` に `.refine` として付く）。
 * 許可する MIME は実行できないラスター画像だけ（SVG / HTML は除外）、サイズは 5MB まで。
 * `file.type` はクライアント申告なので単独では信用しない。配信時の `nosniff` と組み合わせて、
 * 実行可能なコンテンツが描画面に届かないようにしている。
 */
alias imageFileRefine = ".refine((file) => ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type), { message: '画像は PNG / JPEG / WebP / GIF のいずれかにしてください' }).refine((file) => file.size <= 5242880, { message: '画像は 5MB 以下にしてください' })";

/** ユーザー ID（サーバー発行の cuid2、英数字 24 文字）。パスパラメータや外部キーの取り違えを防ぐため brand を付ける。 */
@format("cuid2")
@extension("x-error-message", "ユーザー ID の形式が正しくありません")
@extension("x-brand", "UserId")
scalar userId extends string;

/** ログインした端末の ID（サーバー発行の cuid2、英数字 24 文字。リフレッシュトークンの系列 ID）。 */
@format("cuid2")
@extension("x-error-message", "端末 ID の形式が正しくありません")
@extension("x-brand", "DeviceId")
scalar deviceId extends string;

/** 投稿 ID（サーバー発行の cuid2、英数字 24 文字）。 */
@format("cuid2")
@extension("x-error-message", "投稿 ID の形式が正しくありません")
@extension("x-brand", "PostId")
scalar postId extends string;

/** 通知 ID（サーバー発行の cuid2、英数字 24 文字）。 */
@format("cuid2")
@extension("x-error-message", "通知 ID の形式が正しくありません")
@extension("x-brand", "NotificationId")
scalar notificationId extends string;

/** コメント ID（サーバー発行の cuid2、英数字 24 文字）。 */
@format("cuid2")
@extension("x-error-message", "コメント ID の形式が正しくありません")
@extension("x-brand", "CommentId")
scalar commentId extends string;

/**
 * ユーザー名。ID であり、人が読める自然キーでもある（`/users/{username}` のパスパラメータ）。
 * userId との取り違えは実バグになるので、形式を制約して brand を付ける。
 * X にならい、英数字とアンダースコアのみ・15 文字以内。
 * 大文字・小文字は区別せずに一意で、検索も区別しない（alice がいれば Alice は登録できず、`/users/ALICE` でも alice を返す）。
 * 表記は登録したまま返す。
 */
@pattern("^[a-zA-Z0-9_]{1,15}$")
@maxLength(15)
@extension(
  "x-error-message",
  "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
)
@extension("x-brand", "Username")
scalar username extends string;

/**
 * ユーザー名の補完に使う検索語。ユーザー名の先頭の何文字か（`@al` まで打ったときの `al`）。
 * 使える文字と長さは username と同じ。大文字・小文字は区別しない。
 */
@pattern("^[a-zA-Z0-9_]{1,15}$")
@maxLength(15)
@extension(
  "x-error-message",
  "検索語は 15 文字以内の英数字とアンダースコアで入力してください"
)
@extension("x-brand", "UsernamePrefix")
scalar usernamePrefix extends string;

/** メールアドレス（RFC 形式）。正規化（前後の空白除去・小文字化）は zod に任せる。 */
@format("email")
@maxLength(254)
@extension("x-error-message", "メールアドレスの形式が正しくありません")
@extension("x-trim", true)
@extension("x-toLowerCase", true)
@extension("x-brand", "Email")
scalar email extends string;

/**
 * パスワード（平文、8〜72 文字、UTF-8 で 72 バイト以内）。
 * 新規登録・ログイン・本人確認の「現在のパスワード」に共通で使う。
 */
@minLength(8)
@maxLength(72)
@extension("x-error-message", "パスワードは文字列で入力してください")
@extension("x-minLength-message", "パスワードは 8 文字以上で入力してください")
@extension("x-maxLength-message", "パスワードは 72 文字以内で入力してください")
@extension("x-refine", passwordBytesRefine)
@extension("x-brand", "Password")
scalar password extends string;

/**
 * 変更後のパスワード（password と同じ制約、8〜72 文字、UTF-8 で 72 バイト以内）。
 * Password とは別の brand を付け、パスワード変更で currentPassword（Password）と
 * newPassword を取り違える（新しい方で照合する・古い方を保存する）ことを
 * 実行時バグではなく型エラーにする。
 */
@minLength(8)
@maxLength(72)
@extension("x-error-message", "新しいパスワードは文字列で入力してください")
@extension(
  "x-minLength-message",
  "新しいパスワードは 8 文字以上で入力してください"
)
@extension(
  "x-maxLength-message",
  "新しいパスワードは 72 文字以内で入力してください"
)
@extension("x-refine", passwordBytesRefine)
@extension("x-brand", "NewPassword")
scalar newPassword extends string;

/**
 * プロフィールの外部リンク URL（http / https のみ、100 文字以内）。
 * ProfileView はこの値をそのまま `href` に渡すので、`javascript:` などの危険なスキームは
 * 契約の段階で弾く（保存型 XSS 対策）。
 * 空文字は「リンクなし」を意味し許可する（DB の既定値 `''` と同じ）。
 */
@maxLength(100)
@pattern("^(https?://\\S+)?$")
@extension(
  "x-error-message",
  "リンクは http:// または https:// で始まる URL を入力してください"
)
@extension("x-maxLength-message", "リンクは 100 文字以内で入力してください")
@extension("x-brand", "ProfileLink")
@extension("x-trim", true)
scalar profileLink extends string;

/** 表示名（1〜50 文字）。前後の空白は除く。 */
@minLength(1)
@maxLength(50)
@extension("x-minLength-message", "表示名を入力してください")
@extension("x-maxLength-message", "表示名は 50 文字以内で入力してください")
@extension("x-trim", true)
scalar fullName extends string;

/** 自己紹介（160 文字以内）。空文字は「自己紹介なし」を意味し許可する。 */
@maxLength(160)
@extension("x-maxLength-message", "自己紹介は 160 文字以内で入力してください")
scalar bio extends string;

/**
 * 投稿の本文（1〜280 文字）。前後の空白は除く。本文なしで画像だけを投稿するときは、項目ごと省略する。
 * メンション（`@ユーザー名`）は 10 人まで。
 */
@minLength(1)
@maxLength(280)
@extension("x-minLength-message", "本文を入力してください")
@extension("x-maxLength-message", "本文は 280 文字以内で入力してください")
@extension("x-trim", true)
@extension("x-refine", mentionLimitRefine)
scalar postText extends string;

/** コメントの本文（1〜280 文字）。前後の空白は除く。 */
@minLength(1)
@maxLength(280)
@extension("x-minLength-message", "コメントを入力してください")
@extension("x-maxLength-message", "コメントは 280 文字以内で入力してください")
@extension("x-trim", true)
scalar commentText extends string;

/**
 * 投稿に埋め込む軽量なユーザー表現。
 * エッジのペイロードを小さく保つため、フォロワー一覧のような重いデータは意図的に含めない。
 */
@example(#{
  id: "kx9a2b3c4d5e6f7g8h9i0j1k",
  username: "alice",
  fullName: "Alice",
  profileImg: "/api/media/avatars/kx9a2b3c4d5e6f7g8h9i0j1k",
})
model UserSummary {
  /** ユーザー ID */
  id: userId;

  /** ユーザー名 */
  username: username;

  /** 表示名 */
  fullName: string;

  /** プロフィール画像の配信 URL（`/api/media/…`。未設定なら null） */
  profileImg: string | null;
}

/** ユーザーの概要の一覧（ユーザー名の補完の候補・投稿のメンションなど） */
model UserSummaryList is Array<UserSummary>;

/** プロフィール（自分・他人のプロフィール表示）。 */
@example(#{
  id: "al9a2b3c4d5e6f7g8h9i0j1k",
  username: "alice",
  fullName: "Alice",
  profileImg: "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  coverImg: "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  bio: "Web とコーヒーが好きです",
  link: "https://example.com",
  followersCount: 128,
  followingCount: 87,
  isFollowing: false,
  createdAt: utcDateTime.fromISO("2024-01-01T00:00:00.000Z"),
})
model UserProfile {
  /** ユーザー ID */
  id: userId;

  /** ユーザー名 */
  username: username;

  /** 表示名 */
  fullName: string;

  /** プロフィール画像の配信 URL（`/api/media/…`。未設定なら null） */
  profileImg: string | null;

  /** カバー画像の配信 URL（`/api/media/…`。未設定なら null） */
  coverImg: string | null;

  /** 自己紹介 */
  bio: string;

  /** 外部リンク URL */
  link: string;

  /** フォロワー数 */
  followersCount: int32;

  /** フォロー数 */
  followingCount: int32;

  /** 閲覧者がこのユーザーをフォローしているか（自分自身なら false） */
  isFollowing: boolean;

  /** アカウント作成日時（ISO 8601） */
  @extension("x-transform", dateTimeTransform)
  createdAt: utcDateTime;
}

/** ログイン中の端末（今有効なリフレッシュトークンの系列）。 */
@example(#{
  id: "rf9a2b3c4d5e6f7g8h9i0j1k",
  ip: "203.0.113.1",
  userAgent: "Mozilla/5.0",
  createdAt: utcDateTime.fromISO("2024-01-01T00:00:00.000Z"),
  lastUsedAt: utcDateTime.fromISO("2024-01-02T00:00:00.000Z"),
  current: true,
})
model Device {
  /** 端末 ID */
  id: deviceId;

  /** 最後に使った IP アドレス（分からなければ null） */
  ip: string | null;

  /** 最後に使ったブラウザ（User-Agent。分からなければ null） */
  userAgent: string | null;

  /** ログインした日時（ISO 8601） */
  @extension("x-transform", dateTimeTransform)
  createdAt: utcDateTime;

  /** 最後に使った日時（ISO 8601） */
  @extension("x-transform", dateTimeTransform)
  lastUsedAt: utcDateTime;

  /** この端末か */
  current: boolean;
}

/** ログイン中の端末の一覧（最後に使った順） */
model DeviceList is Array<Device>;

/** プロフィール一覧（おすすめユーザーなど） */
model UserProfileList is Array<UserProfile>;

/** プロフィール一覧の 1 ページ（フォロー中・フォロワーの一覧）。 */
@example(#{ items: #[], nextCursor: null })
model UserProfilePage {
  /** このページのユーザー（フォローした日時の新しい順） */
  items: UserProfileList;

  /** 次のページのカーソル。もうなければ null */
  nextCursor: cursor | null;
}

/** ログイン中のユーザー（auth の me / signup / login のレスポンス） */
@example(#{
  id: "al9a2b3c4d5e6f7g8h9i0j1k",
  username: "alice",
  fullName: "Alice",
  email: "alice@example.com",
  profileImg: "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  coverImg: "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  bio: "Web とコーヒーが好きです",
  link: "https://example.com",
})
model AuthUser {
  /** ユーザー ID */
  id: userId;

  /** ユーザー名 */
  username: username;

  /** 表示名 */
  fullName: string;

  /** メールアドレス（本人にだけ返す） */
  email: email;

  /** プロフィール画像の配信 URL（`/api/media/…`。未設定なら null） */
  profileImg: string | null;

  /** カバー画像の配信 URL（`/api/media/…`。未設定なら null） */
  coverImg: string | null;

  /** 自己紹介 */
  bio: string;

  /** 外部リンク URL */
  link: string;
}

/** 投稿（レスポンス表現）。 */
@example(#{
  id: "po9a2b3c4d5e6f7g8h9i0j1k",
  text: "はじめての投稿です！",
  img: "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  author: #{
    id: "al9a2b3c4d5e6f7g8h9i0j1k",
    username: "alice",
    fullName: "Alice",
    profileImg: "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  },
  repostCount: 3,
  reposted: false,
  likeCount: 12,
  liked: true,
  commentCount: 2,
  bookmarked: false,
  mentions: #[],
  createdAt: utcDateTime.fromISO("2024-01-01T00:00:00.000Z"),
  updatedAt: utcDateTime.fromISO("2024-01-01T00:00:00.000Z"),
})
model Post {
  /** 投稿 ID */
  id: postId;

  /** 本文（任意。img とどちらかは必須） */
  text?: string;

  /** 添付画像の配信 URL（`/api/media/…`。任意） */
  img?: string;

  /** 投稿者 */
  author: UserSummary;

  /** リポスト数 */
  repostCount: int32;

  /** 閲覧者がリポスト済みか */
  reposted: boolean;

  /** いいね数 */
  likeCount: int32;

  /** 閲覧者がいいね済みか */
  liked: boolean;

  /** コメント数 */
  commentCount: int32;

  /** 閲覧者がブックマーク済みか（ブックマークは本人にしか見えないので、数は返さない） */
  bookmarked: boolean;

  /** このフィード項目をリポストしたユーザー（リポスト由来の項目のときだけ。元の投稿では省略） */
  repostedBy?: UserSummary;

  /**
   * 本文でメンションされたユーザー（`@ユーザー名`。投稿したときに実在したユーザーだけ）。なければ空配列。
   * 画面は、本文の `@ユーザー名` のうちここにあるものだけをプロフィールへのリンクにする。
   */
  mentions: UserSummaryList;

  /** 作成日時（ISO 8601） */
  @extension("x-transform", dateTimeTransform)
  createdAt: utcDateTime;

  /** 更新日時（ISO 8601） */
  @extension("x-transform", dateTimeTransform)
  updatedAt: utcDateTime;
}

/** 投稿一覧 */
model PostList is Array<Post>;

/** 投稿一覧の 1 ページ。 */
@example(#{ items: #[], nextCursor: null })
model PostPage {
  /** このページの投稿（新しい順） */
  items: PostList;

  /** 次のページのカーソル。もうなければ null */
  nextCursor: cursor | null;
}

/** 投稿へのコメント（レスポンス表現）。 */
@example(#{
  id: "co9a2b3c4d5e6f7g8h9i0j1k",
  postId: "po9a2b3c4d5e6f7g8h9i0j1k",
  text: "いいですね！",
  author: #{
    id: "bo9a2b3c4d5e6f7g8h9i0j1k",
    username: "bob",
    fullName: "Bob",
    profileImg: "/api/media/avatars/bo9a2b3c4d5e6f7g8h9i0j1k",
  },
  createdAt: utcDateTime.fromISO("2024-01-01T00:00:00.000Z"),
})
model Comment {
  /** コメント ID */
  id: commentId;

  /** コメントされた投稿の ID */
  postId: postId;

  /** 本文 */
  text: string;

  /** コメントを書いたユーザー */
  author: UserSummary;

  /** 作成日時（ISO 8601） */
  @extension("x-transform", dateTimeTransform)
  createdAt: utcDateTime;
}

/** コメント一覧 */
model CommentList is Array<Comment>;

/** コメント一覧の 1 ページ。 */
@example(#{ items: #[], nextCursor: null })
model CommentPage {
  /** このページのコメント（新しい順） */
  items: CommentList;

  /** 次のページのカーソル。もうなければ null */
  nextCursor: cursor | null;
}

/** 通知の種類。schema.prisma の enum NotificationType と同じ値にそろえる。 */
union NotificationType {
  /** フォローされた */
  follow: "follow",

  /** 投稿でメンションされた */
  mention: "mention",

  /** 投稿にいいねされた */
  like: "like",

  /** 投稿にコメントされた */
  comment: "comment",
}

/** 通知のもとになった投稿の抜粋（メンションされた投稿・いいねやコメントをされた自分の投稿）。 */
@example(#{ id: "po9a2b3c4d5e6f7g8h9i0j1k", text: "@alice こんにちは！" })
model NotificationPost {
  /** 投稿 ID */
  id: postId;

  /** 本文 */
  text?: string;
}

/** 通知 */
@example(#{
  id: "no9a2b3c4d5e6f7g8h9i0j1k",
  type: "follow",
  read: false,
  from: #{
    id: "bo9a2b3c4d5e6f7g8h9i0j1k",
    username: "bob",
    fullName: "Bob",
    profileImg: "/api/media/avatars/bo9a2b3c4d5e6f7g8h9i0j1k",
  },
  createdAt: utcDateTime.fromISO("2024-01-01T00:00:00.000Z"),
})
model Notification {
  /** 通知 ID */
  id: notificationId;

  /** 種類（follow / mention / like / comment） */
  type: NotificationType;

  /** 既読フラグ */
  read: boolean;

  /** 通知を発生させたユーザー */
  from: UserSummary;

  /** 通知のもとになった投稿（mention / like / comment のとき。follow では省略） */
  post?: NotificationPost;

  /** 作成日時（ISO 8601） */
  @extension("x-transform", dateTimeTransform)
  createdAt: utcDateTime;
}

/** 通知一覧 */
model NotificationList is Array<Notification>;

/** 通知一覧の 1 ページ。 */
@example(#{ items: #[], nextCursor: null, unreadCount: 0 })
model NotificationPage {
  /** このページの通知（新しい順） */
  items: NotificationList;

  /** 次のページのカーソル。もうなければ null */
  nextCursor: cursor | null;

  /** 未読の通知の数（ページに関係なく全件） */
  unreadCount: int32;
}

/** 新規登録の入力（すべて必須）。username はログイン ID（ログインは username + password で照合する）。 */
@example(#{
  username: "alice",
  fullName: "Alice",
  email: "alice@example.com",
  password: "secret123",
})
model CreateUserRequest {
  /** ユーザー名 */
  username: username;

  /** 表示名 */
  fullName: fullName;

  /** メールアドレス */
  email: email;

  /** パスワード */
  password: password;
}

/** 認証アプリが表示する 6 桁のコード（TOTP、RFC 6238）。 */
@pattern("^[0-9]{6}$")
@maxLength(6)
@extension("x-error-message", "6 桁の数字を入力してください")
scalar totpCode extends string;

/**
 * 2 段階目で入力するコード。認証アプリの 6 桁のコードか、リカバリーコード（XXXX-XXXX-XXXX-XXXX）。
 * 入口の検証で、どちらのコードかを見分けて `{ kind: "totp" | "recovery", code }` に変える（usecase はこれで分岐する）。
 */
@pattern("^([0-9]{6}|[A-Za-z2-7]{4}(-?[A-Za-z2-7]{4}){3})$")
@maxLength(19)
@extension("x-transform", secondFactorCodeTransform)
scalar secondFactorCode extends string;

/** パスワードを確かめたあとの、2 段階認証の次の手順。 */
@example(#{ step: "verify" })
model TwoFactorChallenge {
  /** 次の手順。setup は認証アプリの設定（まだ設定していないとき）、verify はコードの入力 */
  step: "setup" | "verify";
}

/** 認証アプリに登録する情報。 */
@example(#{
  secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
  uri: "otpauth://totp/X%20%E3%82%AF%E3%83%AD%E3%83%BC%E3%83%B3:alice?issuer=X%20%E3%82%AF%E3%83%AD%E3%83%BC%E3%83%B3&secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&algorithm=SHA1&digits=6&period=30",
})
model TotpSetup {
  /** 秘密の値（base32）。QR コードを読み取れないときに、認証アプリに手で入力する */
  secret: string;

  /** 認証アプリに読み取らせる URI（otpauth://）。画面はこれを QR コードにする */
  uri: string;
}

/** 認証アプリの設定の最後に、表示されたコードを確かめる。 */
@example(#{ code: "123456" })
model ConfirmTotpRequest {
  /** 認証アプリに表示された 6 桁のコード */
  code: totpCode;
}

/** 2 段階目のコードの入力。 */
@example(#{ code: "123456" })
model VerifyTotpRequest {
  /** 認証アプリの 6 桁のコードか、リカバリーコード */
  code: secondFactorCode;
}

/** 2 段階認証の設定が終わったときの応答。 */
@example(#{
  user: #{
    id: "al9a2b3c4d5e6f7g8h9i0j1k",
    username: "alice",
    fullName: "Alice",
    email: "alice@example.com",
    profileImg: null,
    coverImg: null,
    bio: "",
    link: "",
  },
  recoveryCodes: #["ABCD-EFGH-IJKL-MNOP", "QRST-UVWX-YZ23-4567"],
})
model TotpEnrollment {
  /** ログインしたユーザー */
  user: AuthUser;

  /** リカバリーコード（10 個）。認証アプリを使えないときに 1 回ずつ使える。表示はこのときだけ */
  recoveryCodes: string[];
}

/** リカバリーコードの作り直しのための再認証。現在のパスワードと 2 段階認証のコードを送る。 */
@example(#{ currentPassword: "secret123", secondFactorCode: "123456" })
model RecoveryCodesRequest {
  /** 現在のパスワード */
  currentPassword: password;

  /** 2 段階認証のコード（6 桁かリカバリーコード） */
  secondFactorCode: secondFactorCode;
}

/** 作り直したリカバリーコード。 */
@example(#{ recoveryCodes: #["ABCD-EFGH-IJKL-MNOP", "QRST-UVWX-YZ23-4567"] })
model RecoveryCodes {
  /** 新しいリカバリーコード（10 個）。前のコードのうち、まだ使っていないものは使えなくなる。表示はこのときだけ */
  recoveryCodes: string[];
}

/** ログイン（username + password）。 */
@example(#{ username: "alice", password: "secret123" })
model CreateSessionRequest {
  /** ユーザー名 */
  username: username;

  /** パスワード */
  password: password;
}

/** プロフィールの部分更新（PATCH。全項目任意）。画像はファイルで送る（multipart/form-data）。 */
model UpdateMeRequest {
  /** 表示名 */
  fullName?: HttpPart<fullName>;

  /** 自己紹介 */
  bio?: HttpPart<bio>;

  /** 外部リンク URL */
  link?: HttpPart<profileLink>;

  /** プロフィール画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下） */
  @extension("x-refine", imageFileRefine)
  profileImg?: HttpPart<bytes>;

  /** カバー画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下） */
  @extension("x-refine", imageFileRefine)
  coverImg?: HttpPart<bytes>;

  /** 現在のパスワード（パスワード変更時のみ。newPassword と一緒に送る） */
  currentPassword?: HttpPart<password>;

  /** 新しいパスワード（パスワード変更時のみ。currentPassword と一緒に送る） */
  newPassword?: HttpPart<newPassword>;

  /** 2 段階認証のコード（6 桁かリカバリーコード）。パスワードを変えるときは必須 */
  secondFactorCode?: HttpPart<secondFactorCode>;
}

/** アカウント削除のための再認証。破壊的で取り消せないので、現在のパスワードと 2 段階認証のコードを必須にする（JSON）。 */
@example(#{ currentPassword: "secret123", secondFactorCode: "123456" })
model DeleteMeRequest {
  /** 現在のパスワード */
  currentPassword: password;

  /** 2 段階認証のコード（6 桁かリカバリーコード） */
  secondFactorCode: secondFactorCode;
}

/** 投稿の作成（text か img のどちらかが必須。組み合わせは usecase で検証する）。画像はファイルで送る（multipart/form-data）。 */
#suppress "typespeclint/property-required" "text か img のどちらか一方でよいので、両方を省略可能にしている（組み合わせは usecase で検証する）"
model CreatePostRequest {
  /** 本文（これか img のどちらかが必須）。前後の空白は契約側で除去する。 */
  text?: HttpPart<postText>;

  /** 添付画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下） */
  @extension("x-refine", imageFileRefine)
  img?: HttpPart<bytes>;
}

/** コメントの作成。 */
@example(#{ text: "いいですね！" })
model CreateCommentRequest {
  /** 本文。前後の空白は契約側で除去する。 */
  text: commentText;
}

/** 業務ルールに反するリクエスト（本文も画像もない投稿など）の RFC 9457 Problem Details。 */
@example(#{
  type: "/problems/bad-request",
  title: "Bad Request",
  status: 400,
  detail: "本文を入力するか画像を添付してください",
  instance: "/api/posts",
})
model BadRequestProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/bad-request";

  /** problem type の短い要約 */
  title: "Bad Request";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 400;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;
}

/** 400 Bad Request（`application/problem+json`） */
@error
model BadRequestProblemResponse {
  @statusCode statusCode: 400;
  @header contentType: "application/problem+json";
  @body body: BadRequestProblem;
}

/**
 * セッションがない・無効なときの RFC 9457 Problem Details。
 * 認証に失敗した具体的な理由は意図的に区別しない。
 */
@example(#{
  type: "/problems/unauthorized",
  title: "Unauthorized",
  status: 401,
  detail: "ログインが必要です",
  instance: "/api/auth/me",
})
model UnauthorizedProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/unauthorized";

  /** problem type の短い要約 */
  title: "Unauthorized";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 401;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;
}

/** 401 Unauthorized（`application/problem+json`） */
@error
model UnauthorizedProblemResponse {
  @statusCode statusCode: 401;
  @header contentType: "application/problem+json";
  @body body: UnauthorizedProblem;
}

/** 権限のない操作（他人の投稿の削除）の RFC 9457 Problem Details。 */
@example(#{
  type: "/problems/forbidden",
  title: "Forbidden",
  status: 403,
  detail: "このリソースにアクセスする権限がありません。",
  instance: "/api/posts",
})
model ForbiddenProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/forbidden";

  /** problem type の短い要約 */
  title: "Forbidden";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 403;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;
}

/** 403 Forbidden（`application/problem+json`） */
@error
model ForbiddenProblemResponse {
  @statusCode statusCode: 403;
  @header contentType: "application/problem+json";
  @body body: ForbiddenProblem;
}

/**
 * 再認証の失敗の RFC 9457 Problem Details。パスワードの変更・アカウントの削除・リカバリーコードの作り直しで
 * 送った現在のパスワードか 2 段階認証のコードが違うときに返す。どちらが違ったかを field で示す（拡張メンバー）。
 */
@example(#{
  type: "/problems/reauthentication-failed",
  title: "Forbidden",
  status: 403,
  detail: "現在のパスワードが正しくありません",
  instance: "/api/users/me",
  field: "currentPassword",
})
model ReauthenticationProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/reauthentication-failed";

  /** problem type の短い要約 */
  title: "Forbidden";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 403;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;

  /** 違っていた入力（現在のパスワードか、2 段階認証のコード） */
  field: "currentPassword" | "secondFactorCode";
}

/** 再認証の失敗のレスポンス（403）。 */
@error
model ReauthenticationProblemResponse {
  @statusCode statusCode: 403;
  @header contentType: "application/problem+json";
  @body body: ReauthenticationProblem;
}

/** 存在しないリソースの RFC 9457 Problem Details。 */
@example(#{
  type: "/problems/not-found",
  title: "Not Found",
  status: 404,
  detail: "リソースが見つかりません。",
  instance: "/api/posts",
})
model NotFoundProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/not-found";

  /** problem type の短い要約 */
  title: "Not Found";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 404;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;
}

/** 404 Not Found（`application/problem+json`） */
@error
model NotFoundProblemResponse {
  @statusCode statusCode: 404;
  @header contentType: "application/problem+json";
  @body body: NotFoundProblem;
}

/** 状態の衝突（ユーザー名・メールアドレスの重複、自分自身のフォローなど）の RFC 9457 Problem Details。 */
@example(#{
  type: "/problems/conflict",
  title: "Conflict",
  status: 409,
  detail: "リソースの現在の状態と衝突しています。",
  instance: "/api/posts",
})
model ConflictProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/conflict";

  /** problem type の短い要約 */
  title: "Conflict";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 409;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;
}

/** 409 Conflict（`application/problem+json`） */
@error
model ConflictProblemResponse {
  @statusCode statusCode: 409;
  @header contentType: "application/problem+json";
  @body body: ConflictProblem;
}

/** 検証に失敗した 1 項目。 */
@example(#{
  field: "password",
  message: "パスワードは 8 文字以上で入力してください",
})
model FieldError {
  /** エラーが起きた項目のドット区切りパス */
  field: string;

  /** エラーメッセージ */
  message: string;
}

/**
 * 検証に失敗したリクエストの RFC 9457 Problem Details。
 * `errors` は拡張メンバー（RFC 9457 §3.2 で problem type ごとに追加できる）。
 * OpenAPIHono の defaultHook が全ルートでこの形を返し、ハンドラより前で打ち切る。
 */
@example(#{
  type: "/problems/validation-failed",
  title: "Validation Failed",
  status: 422,
  detail: "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  instance: "/api/auth/signup",
  errors: #[
    #{
      field: "username",
      message: "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください",
    }
  ],
})
model ValidationProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/validation-failed";

  /** problem type の短い要約 */
  title: "Validation Failed";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 422;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;

  /** 拡張メンバー: 検証に失敗した項目ごとに 1 件 */
  errors: FieldError[];
}

/** 422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す */
@error
model ValidationProblemResponse {
  @statusCode statusCode: 422;
  @header contentType: "application/problem+json";
  @body body: ValidationProblem;
}

/** 短い時間に同じ操作を繰り返しすぎたときの RFC 9457 Problem Details（ログインの総当たり・リンクプレビューの連打）。 */
@example(#{
  type: "/problems/too-many-requests",
  title: "Too Many Requests",
  status: 429,
  detail: "試行が多すぎます。しばらく待ってから再度お試しください。",
  instance: "/api/auth/login",
})
model TooManyRequestsProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/too-many-requests";

  /** problem type の短い要約 */
  title: "Too Many Requests";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 429;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;
}

/** 429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける */
@error
model TooManyRequestsProblemResponse {
  @statusCode statusCode: 429;
  @header contentType: "application/problem+json";
  @body body: TooManyRequestsProblem;
}

/** 契約違反やその他の予期しないサーバー障害の RFC 9457 Problem Details。 */
@example(#{
  type: "/problems/internal-server-error",
  title: "Internal Server Error",
  status: 500,
  detail: "予期しないエラーが発生しました。",
  instance: "/api/posts",
})
model InternalServerProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/internal-server-error";

  /** problem type の短い要約 */
  title: "Internal Server Error";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 500;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;
}

/** 500 Internal Server Error（`application/problem+json`） */
@error
model InternalServerProblemResponse {
  @statusCode statusCode: 500;
  @header contentType: "application/problem+json";
  @body body: InternalServerProblem;
}

/** DB や R2 に届かないなど、下流の一時的な障害の RFC 9457 Problem Details。 */
@example(#{
  type: "/problems/service-unavailable",
  title: "Service Unavailable",
  status: 503,
  detail: "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  instance: "/api/posts",
})
model ServiceUnavailableProblem {
  /** problem type の識別子（API のベース URI を基準に解決する相対 URI 参照） */
  type: "/problems/service-unavailable";

  /** problem type の短い要約 */
  title: "Service Unavailable";

  /** HTTP ステータスコード（RFC 9457 に従い本文にも記載） */
  status: 503;

  /** この発生に固有の説明 */
  detail: string;

  /** この発生を識別する URI 参照（リクエストパス） */
  instance: string;
}

/** 503 Service Unavailable（`application/problem+json`） */
@error
model ServiceUnavailableProblemResponse {
  @statusCode statusCode: 503;
  @header contentType: "application/problem+json";
  @body body: ServiceUnavailableProblem;
}

@route("/auth")
@tag("auth")
namespace Auth {
  /**
   * 新規登録。ユーザーを作成し、2 段階認証の設定に進む（ログインは設定が終わってから）。
   * 同じ IP アドレスから 60 秒に 5 回を超えると 429。
   */
  @post
  @route("/signup")
  @operationId("createUser")
  @useAuth(NoAuth)
  @returnsDoc("次の手順（setup）。2 段階目の Cookie（__Host-mfa）を発行する。ログインは 2 段階認証の設定が終わってから")
  op signup(@body body: CreateUserRequest):
    | {
        @statusCode statusCode: 201;
        @body body: TwoFactorChallenge;
      }
    | ConflictProblemResponse
    | ValidationProblemResponse
    | TooManyRequestsProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * ログインの 1 段階目（パスワード）。合っていれば、2 段階認証の設定（未設定のとき）かコードの入力に進む。
   * 同じ IP アドレスとユーザー名で 60 秒に 10 回、同じ IP アドレスで 100 回を超えると 429。
   */
  @post
  @route("/login")
  @operationId("createSession")
  @useAuth(NoAuth)
  @returnsDoc("次の手順（setup か verify）。2 段階目の Cookie（__Host-mfa、10 分）を発行する")
  op login(@body body: CreateSessionRequest):
    | {
        @statusCode statusCode: 200;
        @body body: TwoFactorChallenge;
      }
    | UnauthorizedProblemResponse
    | ValidationProblemResponse
    | TooManyRequestsProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** ログアウト。セッションを無効にする（冪等）。 */
  @post
  @route("/logout")
  @operationId("deleteSession")
  @useAuth(NoAuth)
  @returnsDoc("ログアウトした（本文なし）。Cookie のセッションを消す")
  op logout():
    | {
        @statusCode statusCode: 204;
      }
    | InternalServerProblemResponse;

  /**
   * 2 段階認証の設定を始める（まだ設定していないとき）。新しい秘密の値を作り、認証アプリに登録する情報を返す。
   * 2 段階目の Cookie（__Host-mfa、手順 setup）が必要。すでに設定済みなら 409。
   */
  @post
  @route("/totp/setup")
  @operationId("createTotpSetup")
  @useAuth(NoAuth)
  op setupTotp():
    | TotpSetup
    | UnauthorizedProblemResponse
    | ConflictProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 2 段階認証の設定を終える。認証アプリのコードが正しければ有効にし、リカバリーコードを返してログインさせる。
   * 2 段階目の Cookie（手順 setup）が必要。コードが違えば 401、1 人のユーザーで 60 秒に 10 回を超えると 429。
   */
  @post
  @route("/totp/confirm")
  @operationId("createTotpEnrollment")
  @useAuth(NoAuth)
  @returnsDoc("ログインしたユーザーとリカバリーコード。Cookie にセッションを発行する")
  op confirmTotp(@body body: ConfirmTotpRequest):
    | TotpEnrollment
    | BadRequestProblemResponse
    | UnauthorizedProblemResponse
    | ValidationProblemResponse
    | TooManyRequestsProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 2 段階目のコード（認証アプリの 6 桁か、リカバリーコード）を確かめてログインさせる。
   * 2 段階目の Cookie（手順 verify）が必要。同じ 6 桁のコードとリカバリーコードは 2 回使えない。
   * コードが違えば 401、1 人のユーザーで 60 秒に 10 回を超えると 429。
   */
  @post
  @route("/totp/verify")
  @operationId("createTotpSession")
  @useAuth(NoAuth)
  @returnsDoc("ログインしたユーザー。Cookie にセッションを発行する")
  op verifyTotp(@body body: VerifyTotpRequest):
    | AuthUser
    | UnauthorizedProblemResponse
    | ValidationProblemResponse
    | TooManyRequestsProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * リカバリーコードを作り直す（セッション必須）。現在のパスワードと 2 段階認証のコードで本人を確かめる
   * （どちらかが違えば 403、コードの入力が 60 秒に 10 回を超えると 429）。前のコードのうち、まだ使っていないものは
   * 使えなくなる。使ったコードの記録は残す。
   */
  @post
  @route("/totp/recovery-codes")
  @operationId("updateRecoveryCodes")
  @returnsDoc("新しいリカバリーコード")
  op regenerateRecoveryCodes(@body body: RecoveryCodesRequest):
    | RecoveryCodes
    | UnauthorizedProblemResponse
    | ReauthenticationProblemResponse
    | ValidationProblemResponse
    | TooManyRequestsProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * すべての端末からログアウトする。ログイン中のユーザーの、すべての端末のログインを取り消し、この端末の Cookie も消す。
   * ほかの端末は、アクセストークンの期限（最大 15 分）が来た時点でログインし直しになる。
   */
  @post
  @route("/logout-all")
  @operationId("deleteSessions")
  @returnsDoc("すべての端末のログインを取り消した（本文なし）")
  op logoutAll():
    | {
        @statusCode statusCode: 204;
      }
    | UnauthorizedProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** ログイン中の端末の一覧を、最後に使った順に返す（セッション必須）。 */
  @get
  @route("/devices")
  @operationId("readDevices")
  op listDevices():
    | DeviceList
    | UnauthorizedProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 選んだ端末をログアウトさせる（セッション必須・冪等）。自分の端末だけを取り消せ、ほかの人の端末や、取り消し済みの
   * 端末の ID を送っても何も起きない（204）。その端末は、アクセストークンの期限（最大 15 分）が来た時点でログインし直しになる。
   */
  @delete
  @route("/devices/{id}")
  @operationId("deleteDevice")
  @returnsDoc("端末のログインを取り消した（本文なし）")
  op deleteDevice(
    /** ログアウトさせる端末の ID */
    @path id: deviceId,
  ):
    | {
        @statusCode statusCode: 204;
      }
    | UnauthorizedProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** ログイン中のユーザーを取得する（セッション必須）。 */
  @get
  @route("/me")
  @operationId("readMe")
  op getMe():
    | AuthUser
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;
}

@route("/users")
@tag("users")
namespace Users {
  /**
   * ユーザー名の先頭が q に一致するユーザーを、ユーザー名の順に 8 人まで返す（大文字・小文字は区別しない）。認証必須。
   * 投稿フォームで `@` に続けて打った文字から、メンションの候補を出すのに使う。一致するユーザーがいなければ空配列。
   */
  @get
  @operationId("readUsers")
  op search(
    /** ユーザー名の先頭の文字（`@al` まで打ったときの `al`） */
    @query q: usernamePrefix,
  ):
    | UserSummaryList
    | UnauthorizedProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** おすすめユーザー（自分とフォロー済みのユーザーを除く）。認証必須。 */
  @get
  @route("/suggested")
  @operationId("readSuggestedUsers")
  op suggested():
    | UserProfileList
    | UnauthorizedProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** ユーザー名でプロフィールを取得する。 */
  @get
  @route("/{username}")
  @operationId("readUser")
  op getProfile(
    /** プロフィールを取得するユーザーのユーザー名 */
    @path username: username,
  ):
    | UserProfile
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * このユーザーをフォローしているユーザー（フォロワー）の一覧。フォローした日時の新しい順、ページング。認証必須。
   * 各ユーザーの isFollowing は、閲覧者がそのユーザーをフォローしているか。
   * `x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。
   */
  @get
  @route("/{username}/followers")
  @operationId("readFollowers")
  @extension("x-pagination", true)
  op followers(
    /** フォロワーを一覧するユーザーのユーザー名 */
    @path username: username,

    /** 前のページの `nextCursor`（省略すると先頭から） */
    @query cursor?: cursor,

    /** 1 ページの件数（1〜50） */
    @query rows: rows,
  ):
    | UserProfilePage
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * このユーザーがフォローしているユーザー（フォロー中）の一覧。フォローした日時の新しい順、ページング。認証必須。
   * 各ユーザーの isFollowing は、閲覧者がそのユーザーをフォローしているか。
   * `x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。
   */
  @get
  @route("/{username}/following")
  @operationId("readFollowing")
  @extension("x-pagination", true)
  op following(
    /** フォロー中を一覧するユーザーのユーザー名 */
    @path username: username,

    /** 前のページの `nextCursor`（省略すると先頭から） */
    @query cursor?: cursor,

    /** 1 ページの件数（1〜50） */
    @query rows: rows,
  ):
    | UserProfilePage
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 自分のプロフィールを部分更新する。認証必須。
   * パスワードを変えるときは、現在のパスワードに加えて 2 段階認証のコードも送る（ステップアップ認証）。
   * どちらかが誤っていれば 403（401 はセッションがない・無効なときだけ）。コードの入力が 60 秒に 10 回を超えると 429。
   */
  @patch
  @route("/me")
  @operationId("updateMe")
  op updateProfile(@multipartBody body: UpdateMeRequest):
    | AuthUser
    | BadRequestProblemResponse
    | UnauthorizedProblemResponse
    | ReauthenticationProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | TooManyRequestsProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 自分のアカウントを完全に削除する。認証必須・取り消し不可。
   * 再認証のため現在のパスワードと 2 段階認証のコードを送る（どちらかが誤っていれば 403。401 はセッションがない・無効な
   * ときだけ。コードの入力が 60 秒に 10 回を超えると 429）。成功すると関連データは
   * カスケード削除され、R2 の画像も片付け、JWT の Cookie を無効にする（204）。
   * username を受け取らないので、削除できるのは呼び出し元自身のアカウントだけ。
   */
  #suppress "typespeclint/parameter-location" "取り消せない操作なので、再認証のため現在のパスワードを本文で受け取る"
  @delete
  @route("/me")
  @operationId("deleteMe")
  @returnsDoc("アカウントを削除した（本文なし）。Cookie のセッションを消す")
  op deleteMe(@body body: DeleteMeRequest):
    | {
        @statusCode statusCode: 204;
      }
    | UnauthorizedProblemResponse
    | ReauthenticationProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | TooManyRequestsProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * ユーザーをフォローする（冪等）。フォロー済みでも 200。自分自身のフォローは 409。
   * フォロー関係は PUT で更新するサブリソースとして表す。
   */
  @put
  @route("/{username}/follow")
  @operationId("createFollow")
  @returnsDoc("フォローした相手のプロフィール")
  op follow(
    /** フォローするユーザーのユーザー名 */
    @path username: username,
  ):
    | {
        @statusCode statusCode: 200;
        @body body: UserProfile;
      }
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ConflictProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** フォローを解除する（冪等）。フォローしていなくても 200。 */
  @delete
  @route("/{username}/follow")
  @operationId("deleteFollow")
  @returnsDoc("フォローを解除した相手のプロフィール")
  op unfollow(
    /** フォローを解除するユーザーのユーザー名 */
    @path username: username,
  ):
    | {
        @statusCode statusCode: 200;
        @body body: UserProfile;
      }
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;
}

/** 投稿一覧のフィードの種類。 */
union FeedType {
  /** 全体のタイムライン（既定） */
  all: "all",

  /** フォロー中のユーザーの投稿（認証必須） */
  following: "following",

  /** 自分がブックマークした投稿（ブックマークした日時の新しい順。認証必須） */
  bookmarks: "bookmarks",
}

@route("/posts")
@tag("posts")
namespace Posts {
  /**
   * 投稿一覧。種類ごとにパスを分けず、1 つのエンドポイントでクエリパラメータにより軸を切り替える。
   *  - feed=all（既定）/ following / bookmarks でタイムラインを切り替える
   *  - author={username} でそのユーザーの投稿とリポストを返す（feed と同時に指定すると feed は無視する）
   * `x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。
   * cursor を省略すると先頭から返す。rows の既定値は codec 式側にある（rows=20）。
   */
  @get
  @operationId("readPosts")
  @extension("x-pagination", true)
  op list(
    /** タイムラインの種類（省略すると all） */
    @query feed?: FeedType,

    /** 指定すると、このユーザー名のユーザーの投稿とリポストを返す（feed は無視する） */
    @query author?: username,

    /** 前のページの `nextCursor`（省略すると先頭から） */
    @query cursor?: cursor,

    /** 1 ページの件数（1〜50） */
    @query rows: rows,
  ):
    | PostPage
    | UnauthorizedProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** 投稿を 1 件取得する。 */
  @get
  @route("/{postId}")
  @operationId("readPost")
  op get(
    /** 取得する投稿の ID */
    @path postId: postId,
  ):
    | Post
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 投稿を作成する。認証必須。text か img のどちらかが必要（なければ 400）。
   * 本文の `@ユーザー名` のうち実在するユーザーをメンションとして記録し、自分以外には通知を送る。
   * メンションが 10 人を超える本文は 422。
   */
  @post
  @operationId("createPost")
  @returnsDoc("作成した投稿")
  op create(@multipartBody body: CreatePostRequest):
    | {
        @statusCode statusCode: 201;
        @body body: Post;
      }
    | BadRequestProblemResponse
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** 投稿を削除する。投稿者本人のみ（それ以外は 403）。認証必須。 */
  @delete
  @route("/{postId}")
  @operationId("deletePost")
  @returnsDoc("投稿を削除した（本文なし）")
  op remove(
    /** 削除する投稿の ID */
    @path postId: postId,
  ):
    | {
        @statusCode statusCode: 204;
      }
    | UnauthorizedProblemResponse
    | ForbiddenProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** 投稿をリポストする（冪等）。リポスト済みでも 200。認証必須。 */
  @put
  @route("/{postId}/repost")
  @operationId("createRepost")
  @returnsDoc("リポストした投稿")
  op repost(
    /** リポストする投稿の ID */
    @path postId: postId,
  ):
    | {
        @statusCode statusCode: 200;
        @body body: Post;
      }
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** リポストを取り消す（冪等）。リポストしていなくても 200。認証必須。 */
  @delete
  @route("/{postId}/repost")
  @operationId("deleteRepost")
  @returnsDoc("リポストを取り消した投稿")
  op unrepost(
    /** リポストを取り消す投稿の ID */
    @path postId: postId,
  ):
    | {
        @statusCode statusCode: 200;
        @body body: Post;
      }
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 投稿にいいねする（冪等）。いいね済みでも 200。認証必須。
   * 自分以外の投稿なら、投稿者に通知（type = like）を送る（同じ投稿へのいいねの通知は 1 人につき 1 件）。
   */
  @put
  @route("/{postId}/like")
  @operationId("createLike")
  @returnsDoc("いいねした投稿")
  op like(
    /** いいねする投稿の ID */
    @path postId: postId,
  ):
    | {
        @statusCode statusCode: 200;
        @body body: Post;
      }
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** いいねを取り消す（冪等）。いいねしていなくても 200。認証必須。 */
  @delete
  @route("/{postId}/like")
  @operationId("deleteLike")
  @returnsDoc("いいねを取り消した投稿")
  op unlike(
    /** いいねを取り消す投稿の ID */
    @path postId: postId,
  ):
    | {
        @statusCode statusCode: 200;
        @body body: Post;
      }
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 投稿をブックマークする（冪等）。ブックマーク済みでも 200。認証必須。
   * ブックマークは本人にしか見えず、投稿者に通知も送らない。一覧は `GET /posts?feed=bookmarks`。
   */
  @put
  @route("/{postId}/bookmark")
  @operationId("createBookmark")
  @returnsDoc("ブックマークした投稿")
  op bookmark(
    /** ブックマークする投稿の ID */
    @path postId: postId,
  ):
    | {
        @statusCode statusCode: 200;
        @body body: Post;
      }
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** ブックマークを外す（冪等）。ブックマークしていなくても 200。認証必須。 */
  @delete
  @route("/{postId}/bookmark")
  @operationId("deleteBookmark")
  @returnsDoc("ブックマークを外した投稿")
  op unbookmark(
    /** ブックマークを外す投稿の ID */
    @path postId: postId,
  ):
    | {
        @statusCode statusCode: 200;
        @body body: Post;
      }
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 投稿へのコメントの一覧（新しい順、ページング）。認証必須。投稿がなければ 404。
   * `x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。
   */
  @get
  @route("/{postId}/comments")
  @operationId("readComments")
  @extension("x-pagination", true)
  op comments(
    /** コメントを一覧する投稿の ID */
    @path postId: postId,

    /** 前のページの `nextCursor`（省略すると先頭から） */
    @query cursor?: cursor,

    /** 1 ページの件数（1〜50） */
    @query rows: rows,
  ):
    | CommentPage
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * 投稿にコメントする。認証必須。投稿がなければ 404。
   * 自分以外の投稿なら、投稿者に通知（type = comment）を送る（同じ投稿へのコメントの通知は 1 人につき 1 件）。
   */
  @post
  @route("/{postId}/comments")
  @operationId("createComment")
  @returnsDoc("作成したコメント")
  op comment(
    /** コメントする投稿の ID */
    @path postId: postId,

    @body body: CreateCommentRequest,
  ):
    | {
        @statusCode statusCode: 201;
        @body body: Comment;
      }
    | UnauthorizedProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /**
   * コメントを削除する。コメントを書いた本人のみ（それ以外は 403）。認証必須。
   * コメントがない・その投稿へのコメントでなければ 404。
   */
  @delete
  @route("/{postId}/comments/{commentId}")
  @operationId("deleteComment")
  @returnsDoc("コメントを削除した（本文なし）")
  op removeComment(
    /** コメントされた投稿の ID */
    @path postId: postId,

    /** 削除するコメントの ID */
    @path commentId: commentId,
  ):
    | {
        @statusCode statusCode: 204;
      }
    | UnauthorizedProblemResponse
    | ForbiddenProblemResponse
    | NotFoundProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;
}

@route("/notifications")
@tag("notifications")
namespace Notifications {
  /** 自分宛ての通知（新しい順、ページング）。認証必須。 */
  @get
  @operationId("readNotifications")
  @extension("x-pagination", true)
  op list(
    /** 前のページの `nextCursor`（省略すると先頭から） */
    @query cursor?: cursor,

    /** 1 ページの件数（1〜50） */
    @query rows: rows,
  ):
    | NotificationPage
    | UnauthorizedProblemResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** 自分宛ての通知をすべて削除する。認証必須（冪等）。 */
  @delete
  @operationId("deleteNotifications")
  @returnsDoc("通知をすべて削除した（本文なし）")
  op deleteAll():
    | {
        @statusCode statusCode: 204;
      }
    | UnauthorizedProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;

  /** 自分宛ての通知をすべて既読にする（冪等）。認証必須。 */
  @post
  @route("/read")
  @operationId("updateNotificationsRead")
  @returnsDoc("通知をすべて既読にした（本文なし）")
  op markRead():
    | {
        @statusCode statusCode: 204;
      }
    | UnauthorizedProblemResponse
    | InternalServerProblemResponse
    | ServiceUnavailableProblemResponse;
}

/** 画像の種類（R2 オブジェクトキーの prefix）。 */
enum MediaPrefix {
  /** 投稿の添付画像 */
  posts,

  /** プロフィール画像 */
  avatars,

  /** カバー画像 */
  covers,
}

/** 画像が見つからない（本文なし）。R2 にそのキーのオブジェクトが無いとき。 */
model MediaNotFoundResponse {
  @statusCode statusCode: 404;
}

@route("/media")
@tag("media")
namespace Media {
  /** 投稿画像・アバター・カバー画像を R2 から配信する。キーは prefix/filename。 */
  @get
  @route("/{prefix}/{filename}")
  @operationId("readMedia")
  @useAuth(NoAuth)
  @returnsDoc("画像のバイナリ")
  op get(
    /** 画像の種類（posts / avatars / covers） */
    @path prefix: MediaPrefix,

    /**
     * R2 オブジェクトキーの後半。アップロード時に発行した cuid2（英数字 24 文字）に限る。
     * 配信は認証なしだが、`/` と `.` を許さないことで prefix の越境とパストラバーサルを境界で防ぐ。
     */
    @format("cuid2")
    @extension("x-error-message", "メディアキーの形式が正しくありません")
    @path
    filename: string,
  ):
    | {
        @statusCode statusCode: 200;
        @body body: bytes;
      }
    | MediaNotFoundResponse
    | ValidationProblemResponse
    | InternalServerProblemResponse;
}

/**
 * リンクプレビュー（Open Graph メタデータ）。解決できなかった項目は null。
 * フロントは title か image があるときだけカードを描き、それ以外は素のリンクのまま残す（ベストエフォート）。
 */
@example(#{
  url: "https://hono.dev/",
  title: "Hono - Web framework built on Web Standards",
  description: "Fast, lightweight, built on Web Standards. Support for any JavaScript runtime.",
  image: "https://hono.dev/images/hono-title.png",
  siteName: "Hono",
})
model LinkPreview {
  /** 対象 URL（リクエストされた URL をそのまま返す） */
  url: string;

  /** ページタイトル（og:title、なければ <title>） */
  title: string | null;

  /** 説明（og:description、なければ meta description） */
  description: string | null;

  /** サムネイル画像 URL（og:image を絶対 URL に解決したもの） */
  image: string | null;

  /** サイト名（og:site_name） */
  siteName: string | null;
}

@route("/link-preview")
@tag("link-preview")
namespace LinkPreviewApi {
  /**
   * プレビューカード用に URL の Open Graph メタデータを取得する（認証必須・ベストエフォート）。
   * サーバーは取得した HTML（2MB まで）から正規表現でメタタグを抜き出し、文字列は 300 文字までにする。
   * フロントは結果をクエリキャッシュに短時間保持する。
   * http(s) で始まらない URL は 422、内部向けの宛先（SSRF 対策）は 400。取得に失敗しても空のメタデータに
   * 畳み込んで 200 を返す。1 人のユーザーが 60 秒に 30 回を超えると 429。
   */
  @get
  @operationId("readLinkPreview")
  op get(
    /** メタデータを取得する http(s) の URL（http(s) で始まらなければ入口で 422） */
    @pattern("^https?://")
    @maxLength(2048)
    @query
    url: string,
  ):
    | LinkPreview
    | BadRequestProblemResponse
    | UnauthorizedProblemResponse
    | ValidationProblemResponse
    | TooManyRequestsProblemResponse
    | InternalServerProblemResponse;
}
