import { Data } from 'effect'

/**
 * Effect の失敗チャネルに載せるエラーの一覧。
 *
 * usecase / service はこれらで失敗し、handler が `Match.tag` で HTTP ステータスに振り分けて
 * RFC 9457 の problem document（`application/problem+json`）で返す。
 *
 * どの失敗をここに足すか:
 * - **想定内の失敗**（正しいコードでも起きるもの）は、名前を付けてここに置く。D1・R2・外部サイトの障害
 *   （service が `Effect.tryPromise` の catch で作る）や、業務ルールの違反（usecase が作る）がこれにあたる。
 *   handler はこれを 400 / 404 / 503 などに変換する。
 * - **想定外の失敗**（バグや設定ミス。起きたら直すもの）は、名前を付けない。bcrypt や JWT の署名のように、
 *   引数と設定が正しければ失敗しない処理は `Effect.promise` で包み、失敗したら `app.onError` が 500 を返して
 *   ログに残す。名前を付けて 503 などにすると、直すべき問題を「待てば直る」とクライアントに伝えてしまう。
 *
 * ```mermaid
 * flowchart LR
 *   S[service] -->|DatabaseError / ForeignKeyConstraintError / StorageError| U[usecase]
 *   U -->|業務エラー| H[handler]
 *   H -->|Match.tag| R[problem document]
 * ```
 */

/**
 * D1 の外部キー制約に違反したときのエラー（D1 のメッセージ `FOREIGN KEY constraint failed`）。
 * 参照先の行（投稿・ユーザー）が、書き込みの時点ですでに削除されていたときに起きる。
 * 作るのは参照を書き込む service（createPost / createRepost / createFollow）の catch。
 *
 * データベース側の事実だけを表す（usecase では読み替えない）。handler で 404 Not Found になる。
 * D1 のメッセージにはどの列で違反したかが含まれないので、何が見つからないのか（detail）は
 * handler が route ごとに決める。
 */
export class ForeignKeyConstraintError extends Data.TaggedError('ForeignKeyConstraintError')<{
  /** drizzle / D1 が投げた元の例外。 */
  readonly cause: unknown
}> {}

/**
 * D1（drizzle）へのクエリが失敗したときのエラー。service の `Effect.tryPromise` の catch で作る。
 *
 * handler では常に 503 Service Unavailable になる（原因の `cause` はログにだけ出し、レスポンスには含めない）。
 */
export class DatabaseError extends Data.TaggedError('DatabaseError')<{
  /** drizzle / D1 が投げた元の例外。 */
  readonly cause: unknown
}> {}

/**
 * R2（バケット）の読み書き・削除や、外部サイトからのメタデータの取得が失敗したときのエラー。
 * BucketService と LinkPreviewService（readLinkPreview。タイムアウト・通信失敗など）で作る。
 *
 * handler では 503 Service Unavailable になる（`PATCH /users/me` / `POST /posts`）。
 * 画像配信（readImage）と、補償・投稿やアカウントの削除・古い画像の削除（ベストエフォート）、
 * リンクプレビュー（usecase が空のメタデータに畳む）では握りつぶすので外に出ない。
 */
export class StorageError extends Data.TaggedError('StorageError')<{
  /** R2 や fetch が投げた元の例外。 */
  readonly cause: unknown
}> {}

/**
 * JWT の検証に失敗したときのエラー。JwtService の verifyAccessToken / verifyRefreshToken と、
 * リフレッシュトークンが使えないとき（取り消し済み・期限切れ・再利用）に AuthUseCase.createRefreshedTokens が作る。
 *
 * auth ミドルウェアが受け取り、理由に関係なく同じ 401 Unauthorized を返す（理由はクライアントに見せない）。
 * 理由は、期限切れ（普通に起きる）と、それ以外（改ざん・別の鍵・形式不正など。攻撃の可能性がある）を
 * ログで区別するために持つ。
 */
export class InvalidTokenError extends Data.TaggedError('InvalidTokenError')<{
  /** 検証に失敗した理由。`expired` は期限切れ、`invalid` はそれ以外。 */
  readonly reason: 'expired' | 'invalid'
  /** hono/jwt が投げた例外、または `sub` の検証エラー。 */
  readonly cause: unknown
}> {}

/**
 * ログインに失敗したときのエラー（ユーザー名・パスワードの不一致）。
 *
 * handler では 401 Unauthorized になる。
 * なお、未ログイン（JWT がない・無効）の 401 は auth ミドルウェアが直接返し、このエラーは使わない
 * （無効な JWT は InvalidTokenError）。
 */
export class UnauthorizedError extends Data.TaggedError('UnauthorizedError')<{
  /** クライアントに見せるメッセージ（problem document の detail になる）。 */
  readonly message: string
}> {}

/**
 * 入力が業務ルールに合わないときのエラー。本文も画像もない投稿、形式が正しくない cursor
 * （`GET /posts` / `GET /notifications`）、パスワード変更で現在のパスワードと新しいパスワードの
 * 片方だけが送られたとき（`PATCH /users/me`）に使う。
 *
 * handler では 400 Bad Request になる。
 * `GET /link-preview` で、プレビューを取れない URL（http(s) 以外・形式不正・内部向けの宛先）にも使う。
 */
export class BadRequestError extends Data.TaggedError('BadRequestError')<{
  /** クライアントに見せるメッセージ（problem document の detail になる）。 */
  readonly message: string
}> {}

/**
 * 権限がない操作をしようとしたときのエラー。他人の投稿の削除に使う。
 *
 * ログイン済みのユーザーに「その操作は許可しない」と伝えるもので、セッションがない・無効な 401 とは区別する
 * （クライアントは 401 をセッション切れとして扱い、ログイン画面に戻せる）。
 *
 * handler では 403 Forbidden になる。
 */
export class ForbiddenError extends Data.TaggedError('ForbiddenError')<{
  /** クライアントに見せるメッセージ（problem document の detail になる）。 */
  readonly message: string
}> {}

/**
 * 再認証（パスワードの変更・アカウントの削除・リカバリーコードの作り直し）で、現在のパスワードか
 * 2 段階認証のコードが違うときのエラー。どちらが違ったか（field）を持ち、画面はその欄の下に理由を出す。
 *
 * ログイン済みのユーザーに「その操作は許可しない」と伝えるもので、セッションがない・無効な 401 とは区別する。
 *
 * handler では 403 Forbidden（type は `/problems/reauthentication-failed`）になる。
 */
export class ReauthenticationError extends Data.TaggedError('ReauthenticationError')<{
  /** 違っていた入力 */
  readonly field: 'currentPassword' | 'secondFactorCode'
  /** クライアントに見せるメッセージ（problem document の detail になる）。 */
  readonly message: string
}> {}

/**
 * 対象（ユーザー・投稿）が見つからないときのエラー。usecase が、service の結果（undefined）や
 * makePost の結果（投稿者を解決できず undefined）を見て作る。
 *
 * handler では 404 Not Found になる。
 */
export class NotFoundError extends Data.TaggedError('NotFoundError')<{
  /** クライアントに見せるメッセージ（problem document の detail になる）。 */
  readonly message: string
}> {}

/**
 * 今の状態と衝突するときのエラー。登録時のユーザー名・メールアドレスの重複と、
 * 自分自身へのフォローに使う。重複は、事前の確認（readConflictingUser）で見つかったときと、
 * その後に同じ値が登録されて createUser が何も挿入しなかった（ON CONFLICT DO NOTHING）ときの両方。
 *
 * handler では 409 Conflict になる。
 */
export class ConflictError extends Data.TaggedError('ConflictError')<{
  /** クライアントに見せるメッセージ（problem document の detail になる）。 */
  readonly message: string
}> {}

/**
 * 短い時間に同じ操作を繰り返しすぎたときのエラー。ログイン（IP アドレスとユーザー名ごと）と
 * リンクプレビュー（ユーザーごと）で、RateLimitService が上限を超えたと返したときに usecase が作る。
 *
 * handler では 429 Too Many Requests になる。
 */
export class TooManyRequestsError extends Data.TaggedError('TooManyRequestsError')<{
  /** クライアントに見せるメッセージ（problem document の detail になる）。 */
  readonly message: string
  /** 次に試せるまでの秒数（`Retry-After` になる）。 */
  readonly retryAfterSec: number
}> {}
