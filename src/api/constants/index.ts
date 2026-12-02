/**
 * アクセストークン（JWT）を入れる Cookie の名前。`prefix: 'host'` を付けて読み書きするので、実際の名前は
 * `__Host-access` になる（Secure・Path=/・Domain なしが必須になり、同じサイトの別の場所から上書きされない）。
 */
export const ACCESS_TOKEN_COOKIE = 'access' as const
/** リフレッシュトークン（JWT）を入れる Cookie の名前。実際の名前は `__Host-refresh`。 */
export const REFRESH_TOKEN_COOKIE = 'refresh' as const
/** アクセストークンの有効期限（秒）。15 分。切れたら auth ミドルウェアがリフレッシュトークンで出し直す。 */
export const ACCESS_TOKEN_TTL_SEC = 60 * 15
/** リフレッシュトークンの有効期限（秒）。最後にリフレッシュしてから 30 日。 */
export const REFRESH_TOKEN_TTL_SEC = 60 * 60 * 24 * 30
/** ログインからの有効期限の上限（秒）。90 日。使い続けていても、これを過ぎたらログインし直す。 */
export const REFRESH_TOKEN_ABSOLUTE_TTL_SEC = 60 * 60 * 24 * 90
/**
 * 入れ替えたあとの 1 つ前のリフレッシュトークンを許す秒数。画面は同時に何本もリクエストを送るので、
 * 同じリフレッシュトークンが入れ替えの直後に届く。これを再利用（盗難）と見なすと、普通に使っているだけで切れてしまう。
 */
export const REFRESH_TOKEN_REUSE_GRACE_SEC = 60
/** 1 人のユーザーが同時にログインできる端末の数。超えたら、いちばん長く使っていない端末を取り消す。 */
export const MAX_DEVICES_PER_USER = 5
/** JWT の署名アルゴリズム。鍵は環境変数 JWT_SECRET（32 文字以上）。 */
export const JWT_ALG = 'HS256' as const
/** JWT の発行者（iss）。検証のときに一致を確かめる。 */
export const JWT_ISSUER = 'hakodate-x' as const
/** アクセストークンの受け取り手（aud）。リフレッシュトークンと取り違えて使えないよう、値を分ける。 */
export const JWT_ACCESS_AUDIENCE = 'hakodate-x:api' as const
/** リフレッシュトークンの受け取り手（aud）。 */
export const JWT_REFRESH_AUDIENCE = 'hakodate-x:refresh' as const
/** 2 段階目待ちのトークンの受け取り手（aud）。パスワードを確かめたあと、2 段階目が終わるまでだけ使う。 */
export const JWT_MFA_AUDIENCE = 'hakodate-x:mfa' as const
/** 2 段階目待ちのトークンを入れる Cookie の名前。実際の名前は `__Host-mfa`。 */
export const MFA_TOKEN_COOKIE = 'mfa' as const
/** 2 段階目待ちのトークンの有効期限（秒）。10 分。過ぎたらパスワードからやり直す。 */
export const MFA_TOKEN_TTL_SEC = 60 * 10
/** 認証アプリに表示するサービスの名前（otpauth:// の issuer）。画面のタイトルと同じ名前にする。`:` は使えない。 */
export const TOTP_ISSUER = 'X クローン' as const
/** 6 桁のコードを続けて間違えられる回数。達したら TOTP_LOCK_SEC のあいだ 6 桁のコードを受け付けない。 */
export const TOTP_MAX_FAILURES = 5
/** 6 桁のコードを受け付けない秒数。15 分。リカバリーコードは受け付ける。 */
export const TOTP_LOCK_SEC = 60 * 15
/** 2 段階認証を設定したときに作るリカバリーコードの数。 */
export const RECOVERY_CODE_COUNT = 10

/**
 * bcrypt のコスト。パスワードのハッシュ化に使う。
 * ユーザーがいないときのログインでも同じコストで bcrypt.hash を実行し、応答時間をそろえる
 * （そろっていないと、ユーザーの有無が応答時間から分かってしまう）。
 */
export const BCRYPT_ROUNDS = 10 as const

/** `GET /users/suggested` で返すおすすめユーザーの最大人数。 */
export const SUGGESTED_USERS_LIMIT = 10 as const

/** 429 の `Retry-After`（秒）。cloudflare.config.ts のレート制限の period（すべて 60 秒）と同じ値にする。 */
export const RATE_LIMIT_RETRY_AFTER_SEC = 60 as const

/** 外部ページの取得全体（リダイレクトを含む）のタイムアウト（ミリ秒）。遅いページに Worker を占有させない。 */
export const LINK_PREVIEW_TIMEOUT_MS = 5000 as const
/** 外部ページの本文サイズの上限（バイト）。巨大なページを読み込まない。 */
export const LINK_PREVIEW_MAX_BYTES = 2 * 1024 * 1024
/** リダイレクトを追う回数の上限。各ホップの Location は readUrlSafety で検証し直す。 */
export const LINK_PREVIEW_MAX_REDIRECTS = 5 as const
/** 外部ページの取得で送る User-Agent。 */
export const LINK_PREVIEW_USER_AGENT = 'XBot/1.0 (+link-preview)' as const
/** リンクプレビューをキャッシュ（Cache API）に残す秒数。1 日。OGP はめったに変わらない。 */
export const LINK_PREVIEW_CACHE_TTL_SEC = 60 * 60 * 24
/**
 * ユーザー名の補完（`GET /users?q=`）で返す候補の最大数。投稿フォームの下に並べて選ぶ一覧なので、
 * 画面に収まる数にする。
 */
export const USER_SEARCH_LIMIT = 8 as const
