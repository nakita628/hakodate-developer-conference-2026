import { createRoute, z } from '@hono/zod-openapi'

export const FullNameSchema = z
  .string()
  .trim()
  .min(1, { error: '表示名を入力してください' })
  .max(50, { error: '表示名は 50 文字以内で入力してください' })
  .openapi({ description: '表示名（1〜50 文字）。前後の空白は除く。' })
  .openapi('FullName')

export const BioSchema = z
  .string()
  .max(160, { error: '自己紹介は 160 文字以内で入力してください' })
  .openapi({ description: '自己紹介（160 文字以内）。空文字は「自己紹介なし」を意味し許可する。' })
  .openapi('Bio')

export const ProfileLinkSchema = z
  .string({ error: 'リンクは http:// または https:// で始まる URL を入力してください' })
  .trim()
  .regex(/^(https?:\/\/\S+)?$/, {
    error: 'リンクは http:// または https:// で始まる URL を入力してください',
  })
  .max(100, { error: 'リンクは 100 文字以内で入力してください' })
  .brand<'ProfileLink'>()
  .openapi({
    description:
      "プロフィールの外部リンク URL（http / https のみ、100 文字以内）。\nProfileView はこの値をそのまま `href` に渡すので、`javascript:` などの危険なスキームは\n契約の段階で弾く（保存型 XSS 対策）。\n空文字は「リンクなし」を意味し許可する（DB の既定値 `''` と同じ）。",
  })
  .openapi('ProfileLink')

export const PasswordSchema = z
  .string({ error: 'パスワードは文字列で入力してください' })
  .min(8, { error: 'パスワードは 8 文字以上で入力してください' })
  .max(72, { error: 'パスワードは 72 文字以内で入力してください' })
  .refine((value) => new TextEncoder().encode(value).length <= 72, {
    message: 'パスワードが長すぎます（日本語などは 1 文字で 3 バイトとして数えます）',
  })
  .brand<'Password'>()
  .openapi({
    description:
      'パスワード（平文、8〜72 文字、UTF-8 で 72 バイト以内）。\n新規登録・ログイン・本人確認の「現在のパスワード」に共通で使う。',
  })
  .openapi('Password')

export const NewPasswordSchema = z
  .string({ error: '新しいパスワードは文字列で入力してください' })
  .min(8, { error: '新しいパスワードは 8 文字以上で入力してください' })
  .max(72, { error: '新しいパスワードは 72 文字以内で入力してください' })
  .refine((value) => new TextEncoder().encode(value).length <= 72, {
    message: 'パスワードが長すぎます（日本語などは 1 文字で 3 バイトとして数えます）',
  })
  .brand<'NewPassword'>()
  .openapi({
    description:
      '変更後のパスワード（password と同じ制約、8〜72 文字、UTF-8 で 72 バイト以内）。\nPassword とは別の brand を付け、パスワード変更で currentPassword（Password）と\nnewPassword を取り違える（新しい方で照合する・古い方を保存する）ことを\n実行時バグではなく型エラーにする。',
  })
  .openapi('NewPassword')

export const SecondFactorCodeSchema = z
  .string()
  .regex(/^([0-9]{6}|[A-Za-z2-7]{4}(-?[A-Za-z2-7]{4}){3})$/, {
    error: '6 桁のコードか、リカバリーコードを入力してください',
  })
  .max(19)
  .transform((code) =>
    /^[0-9]{6}$/.test(code) ? { kind: 'totp' as const, code } : { kind: 'recovery' as const, code },
  )
  .openapi({
    description:
      '2 段階目で入力するコード。認証アプリの 6 桁のコードか、リカバリーコード（XXXX-XXXX-XXXX-XXXX）。\n入口の検証で、どちらのコードかを見分けて `{ kind: "totp" | "recovery", code }` に変える（usecase はこれで分岐する）。',
  })
  .openapi('SecondFactorCode')

export const UpdateMeRequestSchema = z
  .object({
    fullName: FullNameSchema.exactOptional().openapi({ description: '表示名' }),
    bio: BioSchema.exactOptional().openapi({ description: '自己紹介' }),
    link: ProfileLinkSchema.exactOptional().openapi({ description: '外部リンク URL' }),
    profileImg: z
      .file()
      .refine(
        (file) => ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type),
        { message: '画像は PNG / JPEG / WebP / GIF のいずれかにしてください' },
      )
      .refine((file) => file.size <= 5242880, { message: '画像は 5MB 以下にしてください' })
      .exactOptional()
      .openapi({
        type: 'string',
        format: 'binary',
        description: 'プロフィール画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下）',
      }),
    coverImg: z
      .file()
      .refine(
        (file) => ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type),
        { message: '画像は PNG / JPEG / WebP / GIF のいずれかにしてください' },
      )
      .refine((file) => file.size <= 5242880, { message: '画像は 5MB 以下にしてください' })
      .exactOptional()
      .openapi({
        type: 'string',
        format: 'binary',
        description: 'カバー画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下）',
      }),
    currentPassword: PasswordSchema.exactOptional().openapi({
      description: '現在のパスワード（パスワード変更時のみ。newPassword と一緒に送る）',
    }),
    newPassword: NewPasswordSchema.exactOptional().openapi({
      description: '新しいパスワード（パスワード変更時のみ。currentPassword と一緒に送る）',
    }),
    secondFactorCode: SecondFactorCodeSchema.exactOptional().openapi({
      description: '2 段階認証のコード（6 桁かリカバリーコード）。パスワードを変えるときは必須',
    }),
  })
  .readonly()
  .openapi({ required: [] })
  .openapi('UpdateMeRequest')

export const PostTextSchema = z
  .string()
  .trim()
  .min(1, { error: '本文を入力してください' })
  .max(280, { error: '本文は 280 文字以内で入力してください' })
  .refine(
    (value) =>
      new Set(
        Array.from(
          value.matchAll(/(?<![A-Za-z0-9_@/.])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/gu),
          (match) => (match[1] ?? '').toLowerCase(),
        ),
      ).size <= 10,
    { message: 'メンションは 10 人までにしてください' },
  )
  .openapi({
    description:
      '投稿の本文（1〜280 文字）。前後の空白は除く。本文なしで画像だけを投稿するときは、項目ごと省略する。\nメンション（`@ユーザー名`）は 10 人まで。',
  })
  .openapi('PostText')

export const CreatePostRequestSchema = z
  .object({
    text: PostTextSchema.exactOptional().openapi({
      description: '本文（これか img のどちらかが必須）。前後の空白は契約側で除去する。',
    }),
    img: z
      .file()
      .refine(
        (file) => ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type),
        { message: '画像は PNG / JPEG / WebP / GIF のいずれかにしてください' },
      )
      .refine((file) => file.size <= 5242880, { message: '画像は 5MB 以下にしてください' })
      .exactOptional()
      .openapi({
        type: 'string',
        format: 'binary',
        description: '添付画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下）',
      }),
  })
  .readonly()
  .openapi({ required: [] })
  .openapi('CreatePostRequest')

export const TwoFactorChallengeSchema = z
  .object({
    step: z
      .enum(['setup', 'verify'])
      .openapi({
        description:
          '次の手順。setup は認証アプリの設定（まだ設定していないとき）、verify はコードの入力',
      }),
  })
  .readonly()
  .openapi({
    required: ['step'],
    description: 'パスワードを確かめたあとの、2 段階認証の次の手順。',
    example: { step: 'verify' },
  })
  .openapi('TwoFactorChallenge')

export const ConflictProblemSchema = z
  .object({
    type: z
      .literal('/problems/conflict')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Conflict').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(409)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance'],
    description:
      '状態の衝突（ユーザー名・メールアドレスの重複、自分自身のフォローなど）の RFC 9457 Problem Details。',
    example: {
      type: '/problems/conflict',
      title: 'Conflict',
      status: 409,
      detail: 'リソースの現在の状態と衝突しています。',
      instance: '/api/posts',
    },
  })
  .openapi('ConflictProblem')

export const FieldErrorSchema = z
  .object({
    field: z.string().openapi({ description: 'エラーが起きた項目のドット区切りパス' }),
    message: z.string().openapi({ description: 'エラーメッセージ' }),
  })
  .readonly()
  .openapi({
    required: ['field', 'message'],
    description: '検証に失敗した 1 項目。',
    example: { field: 'password', message: 'パスワードは 8 文字以上で入力してください' },
  })
  .openapi('FieldError')

export const ValidationProblemSchema = z
  .object({
    type: z
      .literal('/problems/validation-failed')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Validation Failed').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(422)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
    errors: z
      .array(FieldErrorSchema)
      .readonly()
      .openapi({ description: '拡張メンバー: 検証に失敗した項目ごとに 1 件' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance', 'errors'],
    description:
      '検証に失敗したリクエストの RFC 9457 Problem Details。\n`errors` は拡張メンバー（RFC 9457 §3.2 で problem type ごとに追加できる）。\nOpenAPIHono の defaultHook が全ルートでこの形を返し、ハンドラより前で打ち切る。',
    example: {
      type: '/problems/validation-failed',
      title: 'Validation Failed',
      status: 422,
      detail: 'リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。',
      instance: '/api/auth/signup',
      errors: [
        {
          field: 'username',
          message: 'ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください',
        },
      ],
    },
  })
  .openapi('ValidationProblem')

export const TooManyRequestsProblemSchema = z
  .object({
    type: z
      .literal('/problems/too-many-requests')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Too Many Requests').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(429)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance'],
    description:
      '短い時間に同じ操作を繰り返しすぎたときの RFC 9457 Problem Details（ログインの総当たり・リンクプレビューの連打）。',
    example: {
      type: '/problems/too-many-requests',
      title: 'Too Many Requests',
      status: 429,
      detail: '試行が多すぎます。しばらく待ってから再度お試しください。',
      instance: '/api/auth/login',
    },
  })
  .openapi('TooManyRequestsProblem')

export const InternalServerProblemSchema = z
  .object({
    type: z
      .literal('/problems/internal-server-error')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Internal Server Error').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(500)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance'],
    description: '契約違反やその他の予期しないサーバー障害の RFC 9457 Problem Details。',
    example: {
      type: '/problems/internal-server-error',
      title: 'Internal Server Error',
      status: 500,
      detail: '予期しないエラーが発生しました。',
      instance: '/api/posts',
    },
  })
  .openapi('InternalServerProblem')

export const ServiceUnavailableProblemSchema = z
  .object({
    type: z
      .literal('/problems/service-unavailable')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Service Unavailable').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(503)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance'],
    description: 'DB や R2 に届かないなど、下流の一時的な障害の RFC 9457 Problem Details。',
    example: {
      type: '/problems/service-unavailable',
      title: 'Service Unavailable',
      status: 503,
      detail: '一時的にサービスを利用できません。時間をおいて再度お試しください。',
      instance: '/api/posts',
    },
  })
  .openapi('ServiceUnavailableProblem')

export const UsernameSchema = z
  .string({ error: 'ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください' })
  .regex(/^[a-zA-Z0-9_]{1,15}$/, {
    error: 'ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください',
  })
  .max(15, { error: 'ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください' })
  .brand<'Username'>()
  .openapi({
    description:
      'ユーザー名。ID であり、人が読める自然キーでもある（`/users/{username}` のパスパラメータ）。\nuserId との取り違えは実バグになるので、形式を制約して brand を付ける。\nX にならい、英数字とアンダースコアのみ・15 文字以内。\n大文字・小文字は区別せずに一意で、検索も区別しない（alice がいれば Alice は登録できず、`/users/ALICE` でも alice を返す）。\n表記は登録したまま返す。',
  })
  .openapi('Username')

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .email({ error: 'メールアドレスの形式が正しくありません' })
      .max(254, { error: 'メールアドレスの形式が正しくありません' }),
  )
  .brand<'Email'>()
  .openapi({
    description: 'メールアドレス（RFC 形式）。正規化（前後の空白除去・小文字化）は zod に任せる。',
  })
  .openapi('Email')

export const CreateUserRequestSchema = z
  .object({
    username: UsernameSchema.openapi({ description: 'ユーザー名' }),
    fullName: FullNameSchema.openapi({ description: '表示名' }),
    email: EmailSchema.openapi({ description: 'メールアドレス' }),
    password: PasswordSchema.openapi({ description: 'パスワード' }),
  })
  .readonly()
  .openapi({
    required: ['username', 'fullName', 'email', 'password'],
    description:
      '新規登録の入力（すべて必須）。username はログイン ID（ログインは username + password で照合する）。',
    example: {
      username: 'alice',
      fullName: 'Alice',
      email: 'alice@example.com',
      password: 'secret123',
    },
  })
  .openapi('CreateUserRequest')

export const UnauthorizedProblemSchema = z
  .object({
    type: z
      .literal('/problems/unauthorized')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Unauthorized').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(401)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance'],
    description:
      'セッションがない・無効なときの RFC 9457 Problem Details。\n認証に失敗した具体的な理由は意図的に区別しない。',
    example: {
      type: '/problems/unauthorized',
      title: 'Unauthorized',
      status: 401,
      detail: 'ログインが必要です',
      instance: '/api/auth/me',
    },
  })
  .openapi('UnauthorizedProblem')

export const CreateSessionRequestSchema = z
  .object({
    username: UsernameSchema.openapi({ description: 'ユーザー名' }),
    password: PasswordSchema.openapi({ description: 'パスワード' }),
  })
  .readonly()
  .openapi({
    required: ['username', 'password'],
    description: 'ログイン（username + password）。',
    example: { username: 'alice', password: 'secret123' },
  })
  .openapi('CreateSessionRequest')

export const TotpSetupSchema = z
  .object({
    secret: z
      .string()
      .openapi({
        description: '秘密の値（base32）。QR コードを読み取れないときに、認証アプリに手で入力する',
      }),
    uri: z
      .string()
      .openapi({
        description: '認証アプリに読み取らせる URI（otpauth://）。画面はこれを QR コードにする',
      }),
  })
  .readonly()
  .openapi({
    required: ['secret', 'uri'],
    description: '認証アプリに登録する情報。',
    example: {
      secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
      uri: 'otpauth://totp/X%20%E3%82%AF%E3%83%AD%E3%83%BC%E3%83%B3:alice?issuer=X%20%E3%82%AF%E3%83%AD%E3%83%BC%E3%83%B3&secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&algorithm=SHA1&digits=6&period=30',
    },
  })
  .openapi('TotpSetup')

export const UserIdSchema = z
  .cuid2({ error: 'ユーザー ID の形式が正しくありません' })
  .brand<'UserId'>()
  .openapi({
    description:
      'ユーザー ID（サーバー発行の cuid2、英数字 24 文字）。パスパラメータや外部キーの取り違えを防ぐため brand を付ける。',
  })
  .openapi('UserId')

export const AuthUserSchema = z
  .object({
    id: UserIdSchema.openapi({ description: 'ユーザー ID' }),
    username: UsernameSchema.openapi({ description: 'ユーザー名' }),
    fullName: z.string().openapi({ description: '表示名' }),
    email: EmailSchema.openapi({ description: 'メールアドレス（本人にだけ返す）' }),
    profileImg: z
      .string()
      .nullable()
      .openapi({ description: 'プロフィール画像の配信 URL（`/api/media/…`。未設定なら null）' }),
    coverImg: z
      .string()
      .nullable()
      .openapi({ description: 'カバー画像の配信 URL（`/api/media/…`。未設定なら null）' }),
    bio: z.string().openapi({ description: '自己紹介' }),
    link: z.string().openapi({ description: '外部リンク URL' }),
  })
  .readonly()
  .openapi({
    required: ['id', 'username', 'fullName', 'email', 'profileImg', 'coverImg', 'bio', 'link'],
    description: 'ログイン中のユーザー（auth の me / signup / login のレスポンス）',
    example: {
      id: 'al9a2b3c4d5e6f7g8h9i0j1k',
      username: 'alice',
      fullName: 'Alice',
      email: 'alice@example.com',
      profileImg: '/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k',
      coverImg: '/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k',
      bio: 'Web とコーヒーが好きです',
      link: 'https://example.com',
    },
  })
  .openapi('AuthUser')

export const TotpEnrollmentSchema = z
  .object({
    user: AuthUserSchema.openapi({ description: 'ログインしたユーザー' }),
    recoveryCodes: z
      .array(z.string())
      .readonly()
      .openapi({
        description:
          'リカバリーコード（10 個）。認証アプリを使えないときに 1 回ずつ使える。表示はこのときだけ',
      }),
  })
  .readonly()
  .openapi({
    required: ['user', 'recoveryCodes'],
    description: '2 段階認証の設定が終わったときの応答。',
    example: {
      user: {
        id: 'al9a2b3c4d5e6f7g8h9i0j1k',
        username: 'alice',
        fullName: 'Alice',
        email: 'alice@example.com',
        profileImg: null,
        coverImg: null,
        bio: '',
        link: '',
      },
      recoveryCodes: ['ABCD-EFGH-IJKL-MNOP', 'QRST-UVWX-YZ23-4567'],
    },
  })
  .openapi('TotpEnrollment')

export const BadRequestProblemSchema = z
  .object({
    type: z
      .literal('/problems/bad-request')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Bad Request').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(400)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance'],
    description:
      '業務ルールに反するリクエスト（本文も画像もない投稿など）の RFC 9457 Problem Details。',
    example: {
      type: '/problems/bad-request',
      title: 'Bad Request',
      status: 400,
      detail: '本文を入力するか画像を添付してください',
      instance: '/api/posts',
    },
  })
  .openapi('BadRequestProblem')

export const TotpCodeSchema = z
  .string({ error: '6 桁の数字を入力してください' })
  .regex(/^[0-9]{6}$/, { error: '6 桁の数字を入力してください' })
  .max(6, { error: '6 桁の数字を入力してください' })
  .openapi({ description: '認証アプリが表示する 6 桁のコード（TOTP、RFC 6238）。' })
  .openapi('TotpCode')

export const ConfirmTotpRequestSchema = z
  .object({ code: TotpCodeSchema.openapi({ description: '認証アプリに表示された 6 桁のコード' }) })
  .readonly()
  .openapi({
    required: ['code'],
    description: '認証アプリの設定の最後に、表示されたコードを確かめる。',
    example: { code: '123456' },
  })
  .openapi('ConfirmTotpRequest')

export const VerifyTotpRequestSchema = z
  .object({
    code: SecondFactorCodeSchema.openapi({
      description: '認証アプリの 6 桁のコードか、リカバリーコード',
    }),
  })
  .readonly()
  .openapi({
    required: ['code'],
    description: '2 段階目のコードの入力。',
    example: { code: '123456' },
  })
  .openapi('VerifyTotpRequest')

export const RecoveryCodesSchema = z
  .object({
    recoveryCodes: z
      .array(z.string())
      .readonly()
      .openapi({
        description:
          '新しいリカバリーコード（10 個）。前のコードのうち、まだ使っていないものは使えなくなる。表示はこのときだけ',
      }),
  })
  .readonly()
  .openapi({
    required: ['recoveryCodes'],
    description: '作り直したリカバリーコード。',
    example: { recoveryCodes: ['ABCD-EFGH-IJKL-MNOP', 'QRST-UVWX-YZ23-4567'] },
  })
  .openapi('RecoveryCodes')

export const ReauthenticationProblemSchema = z
  .object({
    type: z
      .literal('/problems/reauthentication-failed')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Forbidden').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(403)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
    field: z
      .enum(['currentPassword', 'secondFactorCode'])
      .openapi({ description: '違っていた入力（現在のパスワードか、2 段階認証のコード）' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance', 'field'],
    description:
      '再認証の失敗の RFC 9457 Problem Details。パスワードの変更・アカウントの削除・リカバリーコードの作り直しで\n送った現在のパスワードか 2 段階認証のコードが違うときに返す。どちらが違ったかを field で示す（拡張メンバー）。',
    example: {
      type: '/problems/reauthentication-failed',
      title: 'Forbidden',
      status: 403,
      detail: '現在のパスワードが正しくありません',
      instance: '/api/users/me',
      field: 'currentPassword',
    },
  })
  .openapi('ReauthenticationProblem')

export const RecoveryCodesRequestSchema = z
  .object({
    currentPassword: PasswordSchema.openapi({ description: '現在のパスワード' }),
    secondFactorCode: SecondFactorCodeSchema.openapi({
      description: '2 段階認証のコード（6 桁かリカバリーコード）',
    }),
  })
  .readonly()
  .openapi({
    required: ['currentPassword', 'secondFactorCode'],
    description:
      'リカバリーコードの作り直しのための再認証。現在のパスワードと 2 段階認証のコードを送る。',
    example: { currentPassword: 'secret123', secondFactorCode: '123456' },
  })
  .openapi('RecoveryCodesRequest')

export const DeviceIdSchema = z
  .cuid2({ error: '端末 ID の形式が正しくありません' })
  .brand<'DeviceId'>()
  .openapi({
    description:
      'ログインした端末の ID（サーバー発行の cuid2、英数字 24 文字。リフレッシュトークンの系列 ID）。',
  })
  .openapi('DeviceId')

export const DeviceSchema = z
  .object({
    id: DeviceIdSchema.openapi({ description: '端末 ID' }),
    ip: z
      .string()
      .nullable()
      .openapi({ description: '最後に使った IP アドレス（分からなければ null）' }),
    userAgent: z
      .string()
      .nullable()
      .openapi({ description: '最後に使ったブラウザ（User-Agent。分からなければ null）' }),
    createdAt: z
      .date()
      .transform((date) => date.toISOString())
      .openapi({ description: 'ログインした日時（ISO 8601）' }),
    lastUsedAt: z
      .date()
      .transform((date) => date.toISOString())
      .openapi({ description: '最後に使った日時（ISO 8601）' }),
    current: z.boolean().openapi({ description: 'この端末か' }),
  })
  .readonly()
  .openapi({
    required: ['id', 'ip', 'userAgent', 'createdAt', 'lastUsedAt', 'current'],
    description: 'ログイン中の端末（今有効なリフレッシュトークンの系列）。',
    example: {
      id: 'rf9a2b3c4d5e6f7g8h9i0j1k',
      ip: '203.0.113.1',
      userAgent: 'Mozilla/5.0',
      createdAt: '2024-01-01T00:00:00.000Z',
      lastUsedAt: '2024-01-02T00:00:00.000Z',
      current: true,
    },
  })
  .openapi('Device')

export const DeviceListSchema = z
  .array(DeviceSchema)
  .readonly()
  .openapi({ description: 'ログイン中の端末の一覧（最後に使った順）' })
  .openapi('DeviceList')

export const NotFoundProblemSchema = z
  .object({
    type: z
      .literal('/problems/not-found')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Not Found').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(404)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance'],
    description: '存在しないリソースの RFC 9457 Problem Details。',
    example: {
      type: '/problems/not-found',
      title: 'Not Found',
      status: 404,
      detail: 'リソースが見つかりません。',
      instance: '/api/posts',
    },
  })
  .openapi('NotFoundProblem')

export const UsernamePrefixSchema = z
  .string({ error: '検索語は 15 文字以内の英数字とアンダースコアで入力してください' })
  .regex(/^[a-zA-Z0-9_]{1,15}$/, {
    error: '検索語は 15 文字以内の英数字とアンダースコアで入力してください',
  })
  .max(15, { error: '検索語は 15 文字以内の英数字とアンダースコアで入力してください' })
  .brand<'UsernamePrefix'>()
  .openapi({
    description:
      'ユーザー名の補完に使う検索語。ユーザー名の先頭の何文字か（`@al` まで打ったときの `al`）。\n使える文字と長さは username と同じ。大文字・小文字は区別しない。',
  })
  .openapi('UsernamePrefix')

export const UserSummarySchema = z
  .object({
    id: UserIdSchema.openapi({ description: 'ユーザー ID' }),
    username: UsernameSchema.openapi({ description: 'ユーザー名' }),
    fullName: z.string().openapi({ description: '表示名' }),
    profileImg: z
      .string()
      .nullable()
      .openapi({ description: 'プロフィール画像の配信 URL（`/api/media/…`。未設定なら null）' }),
  })
  .readonly()
  .openapi({
    required: ['id', 'username', 'fullName', 'profileImg'],
    description:
      '投稿に埋め込む軽量なユーザー表現。\nエッジのペイロードを小さく保つため、フォロワー一覧のような重いデータは意図的に含めない。',
    example: {
      id: 'kx9a2b3c4d5e6f7g8h9i0j1k',
      username: 'alice',
      fullName: 'Alice',
      profileImg: '/api/media/avatars/kx9a2b3c4d5e6f7g8h9i0j1k',
    },
  })
  .openapi('UserSummary')

export const UserSummaryListSchema = z
  .array(UserSummarySchema)
  .readonly()
  .openapi({ description: 'ユーザーの概要の一覧（ユーザー名の補完の候補・投稿のメンションなど）' })
  .openapi('UserSummaryList')

export const UserProfileSchema = z
  .object({
    id: UserIdSchema.openapi({ description: 'ユーザー ID' }),
    username: UsernameSchema.openapi({ description: 'ユーザー名' }),
    fullName: z.string().openapi({ description: '表示名' }),
    profileImg: z
      .string()
      .nullable()
      .openapi({ description: 'プロフィール画像の配信 URL（`/api/media/…`。未設定なら null）' }),
    coverImg: z
      .string()
      .nullable()
      .openapi({ description: 'カバー画像の配信 URL（`/api/media/…`。未設定なら null）' }),
    bio: z.string().openapi({ description: '自己紹介' }),
    link: z.string().openapi({ description: '外部リンク URL' }),
    followersCount: z.int32().openapi({ description: 'フォロワー数' }),
    followingCount: z.int32().openapi({ description: 'フォロー数' }),
    isFollowing: z
      .boolean()
      .openapi({ description: '閲覧者がこのユーザーをフォローしているか（自分自身なら false）' }),
    createdAt: z
      .date()
      .transform((date) => date.toISOString())
      .openapi({ description: 'アカウント作成日時（ISO 8601）' }),
  })
  .readonly()
  .openapi({
    required: [
      'id',
      'username',
      'fullName',
      'profileImg',
      'coverImg',
      'bio',
      'link',
      'followersCount',
      'followingCount',
      'isFollowing',
      'createdAt',
    ],
    description: 'プロフィール（自分・他人のプロフィール表示）。',
    example: {
      id: 'al9a2b3c4d5e6f7g8h9i0j1k',
      username: 'alice',
      fullName: 'Alice',
      profileImg: '/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k',
      coverImg: '/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k',
      bio: 'Web とコーヒーが好きです',
      link: 'https://example.com',
      followersCount: 128,
      followingCount: 87,
      isFollowing: false,
      createdAt: '2024-01-01T00:00:00.000Z',
    },
  })
  .openapi('UserProfile')

export const UserProfileListSchema = z
  .array(UserProfileSchema)
  .readonly()
  .openapi({ description: 'プロフィール一覧（おすすめユーザーなど）' })
  .openapi('UserProfileList')

export const CursorSchema = z
  .string()
  .regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}\+00:00_[a-z0-9]+$/)
  .max(200)
  .brand<'Cursor'>()
  .openapi({
    description:
      '次のページを取るためのカーソル。前のレスポンスの `nextCursor` をそのまま渡す（中身は見ない前提）。\n省略すると先頭から返す。形は「最後の行の日時（UTC、ミリ秒まで）_ID」。形が違えば入口で 422 にする。',
  })
  .openapi('Cursor')

export const RowsSchema = z.coerce
  .number()
  .pipe(z.int32().min(1).max(50))
  .prefault(20)
  .brand<'Rows'>()
  .openapi({
    description:
      '1 ページあたりの件数（1〜50）。既定は 20。ほかの数値と取り違えないよう brand を付ける。\nD1 は 1 つのクエリに渡せるパラメータが 100 個までなので、投稿 ID を一覧で渡すクエリが\nそれを超えないよう上限を 50 にする。',
  })
  .openapi('Rows')

export const UserProfilePageSchema = z
  .object({
    items: UserProfileListSchema.openapi({
      description: 'このページのユーザー（フォローした日時の新しい順）',
    }),
    nextCursor: CursorSchema.nullable().openapi({
      description: '次のページのカーソル。もうなければ null',
    }),
  })
  .readonly()
  .openapi({
    required: ['items', 'nextCursor'],
    description: 'プロフィール一覧の 1 ページ（フォロー中・フォロワーの一覧）。',
    example: { items: [], nextCursor: null },
  })
  .openapi('UserProfilePage')

export const DeleteMeRequestSchema = z
  .object({
    currentPassword: PasswordSchema.openapi({ description: '現在のパスワード' }),
    secondFactorCode: SecondFactorCodeSchema.openapi({
      description: '2 段階認証のコード（6 桁かリカバリーコード）',
    }),
  })
  .readonly()
  .openapi({
    required: ['currentPassword', 'secondFactorCode'],
    description:
      'アカウント削除のための再認証。破壊的で取り消せないので、現在のパスワードと 2 段階認証のコードを必須にする（JSON）。',
    example: { currentPassword: 'secret123', secondFactorCode: '123456' },
  })
  .openapi('DeleteMeRequest')

export const FeedTypeSchema = z
  .enum(['all', 'following', 'bookmarks'])
  .openapi({ description: '投稿一覧のフィードの種類。' })
  .openapi('FeedType')

export const PostIdSchema = z
  .cuid2({ error: '投稿 ID の形式が正しくありません' })
  .brand<'PostId'>()
  .openapi({ description: '投稿 ID（サーバー発行の cuid2、英数字 24 文字）。' })
  .openapi('PostId')

export const PostSchema = z
  .object({
    id: PostIdSchema.openapi({ description: '投稿 ID' }),
    text: z.string().exactOptional().openapi({ description: '本文（任意。img とどちらかは必須）' }),
    img: z
      .string()
      .exactOptional()
      .openapi({ description: '添付画像の配信 URL（`/api/media/…`。任意）' }),
    author: UserSummarySchema.openapi({ description: '投稿者' }),
    repostCount: z.int32().openapi({ description: 'リポスト数' }),
    reposted: z.boolean().openapi({ description: '閲覧者がリポスト済みか' }),
    likeCount: z.int32().openapi({ description: 'いいね数' }),
    liked: z.boolean().openapi({ description: '閲覧者がいいね済みか' }),
    commentCount: z.int32().openapi({ description: 'コメント数' }),
    bookmarked: z
      .boolean()
      .openapi({
        description:
          '閲覧者がブックマーク済みか（ブックマークは本人にしか見えないので、数は返さない）',
      }),
    repostedBy: UserSummarySchema.exactOptional().openapi({
      description:
        'このフィード項目をリポストしたユーザー（リポスト由来の項目のときだけ。元の投稿では省略）',
    }),
    mentions: UserSummaryListSchema.openapi({
      description:
        '本文でメンションされたユーザー（`@ユーザー名`。投稿したときに実在したユーザーだけ）。なければ空配列。\n画面は、本文の `@ユーザー名` のうちここにあるものだけをプロフィールへのリンクにする。',
    }),
    createdAt: z
      .date()
      .transform((date) => date.toISOString())
      .openapi({ description: '作成日時（ISO 8601）' }),
    updatedAt: z
      .date()
      .transform((date) => date.toISOString())
      .openapi({ description: '更新日時（ISO 8601）' }),
  })
  .readonly()
  .openapi({
    required: [
      'id',
      'author',
      'repostCount',
      'reposted',
      'likeCount',
      'liked',
      'commentCount',
      'bookmarked',
      'mentions',
      'createdAt',
      'updatedAt',
    ],
    description: '投稿（レスポンス表現）。',
    example: {
      id: 'po9a2b3c4d5e6f7g8h9i0j1k',
      text: 'はじめての投稿です！',
      img: '/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k',
      author: {
        id: 'al9a2b3c4d5e6f7g8h9i0j1k',
        username: 'alice',
        fullName: 'Alice',
        profileImg: '/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k',
      },
      repostCount: 3,
      reposted: false,
      likeCount: 12,
      liked: true,
      commentCount: 2,
      bookmarked: false,
      mentions: [],
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    },
  })
  .openapi('Post')

export const PostListSchema = z
  .array(PostSchema)
  .readonly()
  .openapi({ description: '投稿一覧' })
  .openapi('PostList')

export const PostPageSchema = z
  .object({
    items: PostListSchema.openapi({ description: 'このページの投稿（新しい順）' }),
    nextCursor: CursorSchema.nullable().openapi({
      description: '次のページのカーソル。もうなければ null',
    }),
  })
  .readonly()
  .openapi({
    required: ['items', 'nextCursor'],
    description: '投稿一覧の 1 ページ。',
    example: { items: [], nextCursor: null },
  })
  .openapi('PostPage')

export const ForbiddenProblemSchema = z
  .object({
    type: z
      .literal('/problems/forbidden')
      .openapi({
        description: 'problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）',
      }),
    title: z.literal('Forbidden').openapi({ description: 'problem type の短い要約' }),
    status: z
      .literal(403)
      .openapi({ description: 'HTTP ステータスコード（RFC 9457 に従い本文にも記載）' }),
    detail: z.string().openapi({ description: 'この発生に固有の説明' }),
    instance: z.string().openapi({ description: 'この発生を識別する URI 参照（リクエストパス）' }),
  })
  .readonly()
  .openapi({
    required: ['type', 'title', 'status', 'detail', 'instance'],
    description: '権限のない操作（他人の投稿の削除）の RFC 9457 Problem Details。',
    example: {
      type: '/problems/forbidden',
      title: 'Forbidden',
      status: 403,
      detail: 'このリソースにアクセスする権限がありません。',
      instance: '/api/posts',
    },
  })
  .openapi('ForbiddenProblem')

export const CommentIdSchema = z
  .cuid2({ error: 'コメント ID の形式が正しくありません' })
  .brand<'CommentId'>()
  .openapi({ description: 'コメント ID（サーバー発行の cuid2、英数字 24 文字）。' })
  .openapi('CommentId')

export const CommentSchema = z
  .object({
    id: CommentIdSchema.openapi({ description: 'コメント ID' }),
    postId: PostIdSchema.openapi({ description: 'コメントされた投稿の ID' }),
    text: z.string().openapi({ description: '本文' }),
    author: UserSummarySchema.openapi({ description: 'コメントを書いたユーザー' }),
    createdAt: z
      .date()
      .transform((date) => date.toISOString())
      .openapi({ description: '作成日時（ISO 8601）' }),
  })
  .readonly()
  .openapi({
    required: ['id', 'postId', 'text', 'author', 'createdAt'],
    description: '投稿へのコメント（レスポンス表現）。',
    example: {
      id: 'co9a2b3c4d5e6f7g8h9i0j1k',
      postId: 'po9a2b3c4d5e6f7g8h9i0j1k',
      text: 'いいですね！',
      author: {
        id: 'bo9a2b3c4d5e6f7g8h9i0j1k',
        username: 'bob',
        fullName: 'Bob',
        profileImg: '/api/media/avatars/bo9a2b3c4d5e6f7g8h9i0j1k',
      },
      createdAt: '2024-01-01T00:00:00.000Z',
    },
  })
  .openapi('Comment')

export const CommentListSchema = z
  .array(CommentSchema)
  .readonly()
  .openapi({ description: 'コメント一覧' })
  .openapi('CommentList')

export const CommentPageSchema = z
  .object({
    items: CommentListSchema.openapi({ description: 'このページのコメント（新しい順）' }),
    nextCursor: CursorSchema.nullable().openapi({
      description: '次のページのカーソル。もうなければ null',
    }),
  })
  .readonly()
  .openapi({
    required: ['items', 'nextCursor'],
    description: 'コメント一覧の 1 ページ。',
    example: { items: [], nextCursor: null },
  })
  .openapi('CommentPage')

export const CommentTextSchema = z
  .string()
  .trim()
  .min(1, { error: 'コメントを入力してください' })
  .max(280, { error: 'コメントは 280 文字以内で入力してください' })
  .openapi({ description: 'コメントの本文（1〜280 文字）。前後の空白は除く。' })
  .openapi('CommentText')

export const CreateCommentRequestSchema = z
  .object({
    text: CommentTextSchema.openapi({ description: '本文。前後の空白は契約側で除去する。' }),
  })
  .readonly()
  .openapi({
    required: ['text'],
    description: 'コメントの作成。',
    example: { text: 'いいですね！' },
  })
  .openapi('CreateCommentRequest')

export const NotificationIdSchema = z
  .cuid2({ error: '通知 ID の形式が正しくありません' })
  .brand<'NotificationId'>()
  .openapi({ description: '通知 ID（サーバー発行の cuid2、英数字 24 文字）。' })
  .openapi('NotificationId')

export const NotificationTypeSchema = z
  .enum(['follow', 'mention', 'like', 'comment'])
  .openapi({
    description: '通知の種類。schema.prisma の enum NotificationType と同じ値にそろえる。',
  })
  .openapi('NotificationType')

export const NotificationPostSchema = z
  .object({
    id: PostIdSchema.openapi({ description: '投稿 ID' }),
    text: z.string().exactOptional().openapi({ description: '本文' }),
  })
  .readonly()
  .openapi({
    required: ['id'],
    description:
      '通知のもとになった投稿の抜粋（メンションされた投稿・いいねやコメントをされた自分の投稿）。',
    example: { id: 'po9a2b3c4d5e6f7g8h9i0j1k', text: '@alice こんにちは！' },
  })
  .openapi('NotificationPost')

export const NotificationSchema = z
  .object({
    id: NotificationIdSchema.openapi({ description: '通知 ID' }),
    type: NotificationTypeSchema.openapi({
      description: '種類（follow / mention / like / comment）',
    }),
    read: z.boolean().openapi({ description: '既読フラグ' }),
    from: UserSummarySchema.openapi({ description: '通知を発生させたユーザー' }),
    post: NotificationPostSchema.exactOptional().openapi({
      description: '通知のもとになった投稿（mention / like / comment のとき。follow では省略）',
    }),
    createdAt: z
      .date()
      .transform((date) => date.toISOString())
      .openapi({ description: '作成日時（ISO 8601）' }),
  })
  .readonly()
  .openapi({
    required: ['id', 'type', 'read', 'from', 'createdAt'],
    description: '通知',
    example: {
      id: 'no9a2b3c4d5e6f7g8h9i0j1k',
      type: 'follow',
      read: false,
      from: {
        id: 'bo9a2b3c4d5e6f7g8h9i0j1k',
        username: 'bob',
        fullName: 'Bob',
        profileImg: '/api/media/avatars/bo9a2b3c4d5e6f7g8h9i0j1k',
      },
      createdAt: '2024-01-01T00:00:00.000Z',
    },
  })
  .openapi('Notification')

export const NotificationListSchema = z
  .array(NotificationSchema)
  .readonly()
  .openapi({ description: '通知一覧' })
  .openapi('NotificationList')

export const NotificationPageSchema = z
  .object({
    items: NotificationListSchema.openapi({ description: 'このページの通知（新しい順）' }),
    nextCursor: CursorSchema.nullable().openapi({
      description: '次のページのカーソル。もうなければ null',
    }),
    unreadCount: z.int32().openapi({ description: '未読の通知の数（ページに関係なく全件）' }),
  })
  .readonly()
  .openapi({
    required: ['items', 'nextCursor', 'unreadCount'],
    description: '通知一覧の 1 ページ。',
    example: { items: [], nextCursor: null, unreadCount: 0 },
  })
  .openapi('NotificationPage')

export const MediaPrefixSchema = z
  .enum(['posts', 'avatars', 'covers'])
  .openapi({ description: '画像の種類（R2 オブジェクトキーの prefix）。' })
  .openapi('MediaPrefix')

export const LinkPreviewSchema = z
  .object({
    url: z.string().openapi({ description: '対象 URL（リクエストされた URL をそのまま返す）' }),
    title: z
      .string()
      .nullable()
      .openapi({ description: 'ページタイトル（og:title、なければ <title>）' }),
    description: z
      .string()
      .nullable()
      .openapi({ description: '説明（og:description、なければ meta description）' }),
    image: z
      .string()
      .nullable()
      .openapi({ description: 'サムネイル画像 URL（og:image を絶対 URL に解決したもの）' }),
    siteName: z.string().nullable().openapi({ description: 'サイト名（og:site_name）' }),
  })
  .readonly()
  .openapi({
    required: ['url', 'title', 'description', 'image', 'siteName'],
    description:
      'リンクプレビュー（Open Graph メタデータ）。解決できなかった項目は null。\nフロントは title か image があるときだけカードを描き、それ以外は素のリンクのまま残す（ベストエフォート）。',
    example: {
      url: 'https://hono.dev/',
      title: 'Hono - Web framework built on Web Standards',
      description: 'Fast, lightweight, built on Web Standards. Support for any JavaScript runtime.',
      image: 'https://hono.dev/images/hono-title.png',
      siteName: 'Hono',
    },
  })
  .openapi('LinkPreview')

const SessionCookieAuthSecurityScheme = {
  type: 'apiKey',
  in: 'cookie',
  name: '__Host-access',
  description:
    'ログインで発行するアクセストークン（JWT、15 分）の Cookie（`__Host-access`、HttpOnly）。ブラウザが自動で送る。\n期限が切れたら、auth ミドルウェアがリフレッシュトークン（`__Host-refresh`、30 日）で両方を出し直す。\n検証は `src/api/middleware` の auth が行う。公開する op は `@useAuth(NoAuth)` で外す。',
} as const

export const postAuthSignupRoute = createRoute({
  method: 'post',
  path: '/auth/signup',
  tags: ['auth'],
  description:
    '新規登録。ユーザーを作成し、2 段階認証の設定に進む（ログインは設定が終わってから）。\n同じ IP アドレスから 60 秒に 5 回を超えると 429。',
  operationId: 'createUser',
  request: {
    body: { content: { 'application/json': { schema: CreateUserRequestSchema } }, required: true },
  },
  responses: {
    201: {
      description:
        '次の手順（setup）。2 段階目の Cookie（__Host-mfa）を発行する。ログインは 2 段階認証の設定が終わってから',
      content: { 'application/json': { schema: TwoFactorChallengeSchema } },
    },
    409: {
      description: '409 Conflict（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ConflictProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    429: {
      description:
        '429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける',
      content: { 'application/problem+json': { schema: TooManyRequestsProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
  security: [{}],
} as const)

export const postAuthLoginRoute = createRoute({
  method: 'post',
  path: '/auth/login',
  tags: ['auth'],
  description:
    'ログインの 1 段階目（パスワード）。合っていれば、2 段階認証の設定（未設定のとき）かコードの入力に進む。\n同じ IP アドレスとユーザー名で 60 秒に 10 回、同じ IP アドレスで 100 回を超えると 429。',
  operationId: 'createSession',
  request: {
    body: {
      content: { 'application/json': { schema: CreateSessionRequestSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '次の手順（setup か verify）。2 段階目の Cookie（__Host-mfa、10 分）を発行する',
      content: { 'application/json': { schema: TwoFactorChallengeSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    429: {
      description:
        '429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける',
      content: { 'application/problem+json': { schema: TooManyRequestsProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
  security: [{}],
} as const)

export const postAuthLogoutRoute = createRoute({
  method: 'post',
  path: '/auth/logout',
  tags: ['auth'],
  description: 'ログアウト。セッションを無効にする（冪等）。',
  operationId: 'deleteSession',
  responses: {
    204: { description: 'ログアウトした（本文なし）。Cookie のセッションを消す' },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
  },
  security: [{}],
} as const)

export const postAuthTotpSetupRoute = createRoute({
  method: 'post',
  path: '/auth/totp/setup',
  tags: ['auth'],
  description:
    '2 段階認証の設定を始める（まだ設定していないとき）。新しい秘密の値を作り、認証アプリに登録する情報を返す。\n2 段階目の Cookie（__Host-mfa、手順 setup）が必要。すでに設定済みなら 409。',
  operationId: 'createTotpSetup',
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: TotpSetupSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    409: {
      description: '409 Conflict（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ConflictProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
  security: [{}],
} as const)

export const postAuthTotpConfirmRoute = createRoute({
  method: 'post',
  path: '/auth/totp/confirm',
  tags: ['auth'],
  description:
    '2 段階認証の設定を終える。認証アプリのコードが正しければ有効にし、リカバリーコードを返してログインさせる。\n2 段階目の Cookie（手順 setup）が必要。コードが違えば 401、1 人のユーザーで 60 秒に 10 回を超えると 429。',
  operationId: 'createTotpEnrollment',
  request: {
    body: { content: { 'application/json': { schema: ConfirmTotpRequestSchema } }, required: true },
  },
  responses: {
    200: {
      description: 'ログインしたユーザーとリカバリーコード。Cookie にセッションを発行する',
      content: { 'application/json': { schema: TotpEnrollmentSchema } },
    },
    400: {
      description: '400 Bad Request（`application/problem+json`）',
      content: { 'application/problem+json': { schema: BadRequestProblemSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    429: {
      description:
        '429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける',
      content: { 'application/problem+json': { schema: TooManyRequestsProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
  security: [{}],
} as const)

export const postAuthTotpVerifyRoute = createRoute({
  method: 'post',
  path: '/auth/totp/verify',
  tags: ['auth'],
  description:
    '2 段階目のコード（認証アプリの 6 桁か、リカバリーコード）を確かめてログインさせる。\n2 段階目の Cookie（手順 verify）が必要。同じ 6 桁のコードとリカバリーコードは 2 回使えない。\nコードが違えば 401、1 人のユーザーで 60 秒に 10 回を超えると 429。',
  operationId: 'createTotpSession',
  request: {
    body: { content: { 'application/json': { schema: VerifyTotpRequestSchema } }, required: true },
  },
  responses: {
    200: {
      description: 'ログインしたユーザー。Cookie にセッションを発行する',
      content: { 'application/json': { schema: AuthUserSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    429: {
      description:
        '429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける',
      content: { 'application/problem+json': { schema: TooManyRequestsProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
  security: [{}],
} as const)

export const postAuthTotpRecoveryCodesRoute = createRoute({
  method: 'post',
  path: '/auth/totp/recovery-codes',
  tags: ['auth'],
  description:
    'リカバリーコードを作り直す（セッション必須）。現在のパスワードと 2 段階認証のコードで本人を確かめる\n（どちらかが違えば 403、コードの入力が 60 秒に 10 回を超えると 429）。前のコードのうち、まだ使っていないものは\n使えなくなる。使ったコードの記録は残す。',
  operationId: 'updateRecoveryCodes',
  request: {
    body: {
      content: { 'application/json': { schema: RecoveryCodesRequestSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '新しいリカバリーコード',
      content: { 'application/json': { schema: RecoveryCodesSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    403: {
      description: '再認証の失敗のレスポンス（403）。',
      content: { 'application/problem+json': { schema: ReauthenticationProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    429: {
      description:
        '429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける',
      content: { 'application/problem+json': { schema: TooManyRequestsProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const postAuthLogoutAllRoute = createRoute({
  method: 'post',
  path: '/auth/logout-all',
  tags: ['auth'],
  description:
    'すべての端末からログアウトする。ログイン中のユーザーの、すべての端末のログインを取り消し、この端末の Cookie も消す。\nほかの端末は、アクセストークンの期限（最大 15 分）が来た時点でログインし直しになる。',
  operationId: 'deleteSessions',
  responses: {
    204: { description: 'すべての端末のログインを取り消した（本文なし）' },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getAuthDevicesRoute = createRoute({
  method: 'get',
  path: '/auth/devices',
  tags: ['auth'],
  description: 'ログイン中の端末の一覧を、最後に使った順に返す（セッション必須）。',
  operationId: 'readDevices',
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: DeviceListSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const deleteAuthDevicesIdRoute = createRoute({
  method: 'delete',
  path: '/auth/devices/{id}',
  tags: ['auth'],
  description:
    '選んだ端末をログアウトさせる（セッション必須・冪等）。自分の端末だけを取り消せ、ほかの人の端末や、取り消し済みの\n端末の ID を送っても何も起きない（204）。その端末は、アクセストークンの期限（最大 15 分）が来た時点でログインし直しになる。',
  operationId: 'deleteDevice',
  request: {
    params: z.object({
      id: DeviceIdSchema.openapi({
        param: {
          name: 'id',
          in: 'path',
          required: true,
          description: 'ログアウトさせる端末の ID',
          schema: { $ref: '#/components/schemas/deviceId' },
        },
      }),
    }),
  },
  responses: {
    204: { description: '端末のログインを取り消した（本文なし）' },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getAuthMeRoute = createRoute({
  method: 'get',
  path: '/auth/me',
  tags: ['auth'],
  description: 'ログイン中のユーザーを取得する（セッション必須）。',
  operationId: 'readMe',
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: AuthUserSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getUsersRoute = createRoute({
  method: 'get',
  path: '/users',
  tags: ['users'],
  description:
    'ユーザー名の先頭が q に一致するユーザーを、ユーザー名の順に 8 人まで返す（大文字・小文字は区別しない）。認証必須。\n投稿フォームで `@` に続けて打った文字から、メンションの候補を出すのに使う。一致するユーザーがいなければ空配列。',
  operationId: 'readUsers',
  request: {
    query: z.object({
      q: UsernamePrefixSchema.openapi({
        param: {
          name: 'q',
          in: 'query',
          required: true,
          description: 'ユーザー名の先頭の文字（`@al` まで打ったときの `al`）',
          schema: { $ref: '#/components/schemas/usernamePrefix' },
          explode: false,
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: UserSummaryListSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getUsersSuggestedRoute = createRoute({
  method: 'get',
  path: '/users/suggested',
  tags: ['users'],
  description: 'おすすめユーザー（自分とフォロー済みのユーザーを除く）。認証必須。',
  operationId: 'readSuggestedUsers',
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: UserProfileListSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getUsersUsernameRoute = createRoute({
  method: 'get',
  path: '/users/{username}',
  tags: ['users'],
  description: 'ユーザー名でプロフィールを取得する。',
  operationId: 'readUser',
  request: {
    params: z.object({
      username: UsernameSchema.openapi({
        param: {
          name: 'username',
          in: 'path',
          required: true,
          description: 'プロフィールを取得するユーザーのユーザー名',
          schema: { $ref: '#/components/schemas/username' },
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: UserProfileSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getUsersUsernameFollowersRoute = createRoute({
  method: 'get',
  path: '/users/{username}/followers',
  tags: ['users'],
  description:
    'このユーザーをフォローしているユーザー（フォロワー）の一覧。フォローした日時の新しい順、ページング。認証必須。\n各ユーザーの isFollowing は、閲覧者がそのユーザーをフォローしているか。\n`x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。',
  operationId: 'readFollowers',
  request: {
    params: z.object({
      username: UsernameSchema.openapi({
        param: {
          name: 'username',
          in: 'path',
          required: true,
          description: 'フォロワーを一覧するユーザーのユーザー名',
          schema: { $ref: '#/components/schemas/username' },
        },
      }),
    }),
    query: z.object({
      cursor: CursorSchema.openapi({
        param: {
          name: 'cursor',
          in: 'query',
          required: false,
          description: '前のページの `nextCursor`（省略すると先頭から）',
          schema: { $ref: '#/components/schemas/cursor' },
          explode: false,
        },
      }).exactOptional(),
      rows: RowsSchema.openapi({
        param: {
          name: 'rows',
          in: 'query',
          required: true,
          description: '1 ページの件数（1〜50）',
          schema: { $ref: '#/components/schemas/rows' },
          explode: false,
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: UserProfilePageSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getUsersUsernameFollowingRoute = createRoute({
  method: 'get',
  path: '/users/{username}/following',
  tags: ['users'],
  description:
    'このユーザーがフォローしているユーザー（フォロー中）の一覧。フォローした日時の新しい順、ページング。認証必須。\n各ユーザーの isFollowing は、閲覧者がそのユーザーをフォローしているか。\n`x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。',
  operationId: 'readFollowing',
  request: {
    params: z.object({
      username: UsernameSchema.openapi({
        param: {
          name: 'username',
          in: 'path',
          required: true,
          description: 'フォロー中を一覧するユーザーのユーザー名',
          schema: { $ref: '#/components/schemas/username' },
        },
      }),
    }),
    query: z.object({
      cursor: CursorSchema.openapi({
        param: {
          name: 'cursor',
          in: 'query',
          required: false,
          description: '前のページの `nextCursor`（省略すると先頭から）',
          schema: { $ref: '#/components/schemas/cursor' },
          explode: false,
        },
      }).exactOptional(),
      rows: RowsSchema.openapi({
        param: {
          name: 'rows',
          in: 'query',
          required: true,
          description: '1 ページの件数（1〜50）',
          schema: { $ref: '#/components/schemas/rows' },
          explode: false,
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: UserProfilePageSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const deleteUsersMeRoute = createRoute({
  method: 'delete',
  path: '/users/me',
  tags: ['users'],
  description:
    '自分のアカウントを完全に削除する。認証必須・取り消し不可。\n再認証のため現在のパスワードと 2 段階認証のコードを送る（どちらかが誤っていれば 403。401 はセッションがない・無効な\nときだけ。コードの入力が 60 秒に 10 回を超えると 429）。成功すると関連データは\nカスケード削除され、R2 の画像も片付け、JWT の Cookie を無効にする（204）。\nusername を受け取らないので、削除できるのは呼び出し元自身のアカウントだけ。',
  operationId: 'deleteMe',
  request: {
    body: { content: { 'application/json': { schema: DeleteMeRequestSchema } }, required: true },
  },
  responses: {
    204: { description: 'アカウントを削除した（本文なし）。Cookie のセッションを消す' },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    403: {
      description: '再認証の失敗のレスポンス（403）。',
      content: { 'application/problem+json': { schema: ReauthenticationProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    429: {
      description:
        '429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける',
      content: { 'application/problem+json': { schema: TooManyRequestsProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const patchUsersMeRoute = createRoute({
  method: 'patch',
  path: '/users/me',
  tags: ['users'],
  description:
    '自分のプロフィールを部分更新する。認証必須。\nパスワードを変えるときは、現在のパスワードに加えて 2 段階認証のコードも送る（ステップアップ認証）。\nどちらかが誤っていれば 403（401 はセッションがない・無効なときだけ）。コードの入力が 60 秒に 10 回を超えると 429。',
  operationId: 'updateMe',
  request: {
    body: {
      content: {
        'multipart/form-data': {
          schema: UpdateMeRequestSchema,
          encoding: {
            fullName: { contentType: 'text/plain' },
            bio: { contentType: 'text/plain' },
            link: { contentType: 'text/plain' },
            currentPassword: { contentType: 'text/plain' },
            newPassword: { contentType: 'text/plain' },
            secondFactorCode: { contentType: 'text/plain' },
          },
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: AuthUserSchema } },
    },
    400: {
      description: '400 Bad Request（`application/problem+json`）',
      content: { 'application/problem+json': { schema: BadRequestProblemSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    403: {
      description: '再認証の失敗のレスポンス（403）。',
      content: { 'application/problem+json': { schema: ReauthenticationProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    429: {
      description:
        '429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける',
      content: { 'application/problem+json': { schema: TooManyRequestsProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const putUsersUsernameFollowRoute = createRoute({
  method: 'put',
  path: '/users/{username}/follow',
  tags: ['users'],
  description:
    'ユーザーをフォローする（冪等）。フォロー済みでも 200。自分自身のフォローは 409。\nフォロー関係は PUT で更新するサブリソースとして表す。',
  operationId: 'createFollow',
  request: {
    params: z.object({
      username: UsernameSchema.openapi({
        param: {
          name: 'username',
          in: 'path',
          required: true,
          description: 'フォローするユーザーのユーザー名',
          schema: { $ref: '#/components/schemas/username' },
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'フォローした相手のプロフィール',
      content: { 'application/json': { schema: UserProfileSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    409: {
      description: '409 Conflict（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ConflictProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const deleteUsersUsernameFollowRoute = createRoute({
  method: 'delete',
  path: '/users/{username}/follow',
  tags: ['users'],
  description: 'フォローを解除する（冪等）。フォローしていなくても 200。',
  operationId: 'deleteFollow',
  request: {
    params: z.object({
      username: UsernameSchema.openapi({
        param: {
          name: 'username',
          in: 'path',
          required: true,
          description: 'フォローを解除するユーザーのユーザー名',
          schema: { $ref: '#/components/schemas/username' },
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'フォローを解除した相手のプロフィール',
      content: { 'application/json': { schema: UserProfileSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getPostsRoute = createRoute({
  method: 'get',
  path: '/posts',
  tags: ['posts'],
  description:
    '投稿一覧。種類ごとにパスを分けず、1 つのエンドポイントでクエリパラメータにより軸を切り替える。\n- feed=all（既定）/ following / bookmarks でタイムラインを切り替える\n- author={username} でそのユーザーの投稿とリポストを返す（feed と同時に指定すると feed は無視する）\n`x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。\ncursor を省略すると先頭から返す。rows の既定値は codec 式側にある（rows=20）。',
  operationId: 'readPosts',
  request: {
    query: z.object({
      feed: FeedTypeSchema.openapi({
        param: {
          name: 'feed',
          in: 'query',
          required: false,
          description: 'タイムラインの種類（省略すると all）',
          schema: { $ref: '#/components/schemas/FeedType' },
          explode: false,
        },
      }).exactOptional(),
      author: UsernameSchema.openapi({
        param: {
          name: 'author',
          in: 'query',
          required: false,
          description:
            '指定すると、このユーザー名のユーザーの投稿とリポストを返す（feed は無視する）',
          schema: { $ref: '#/components/schemas/username' },
          explode: false,
        },
      }).exactOptional(),
      cursor: CursorSchema.openapi({
        param: {
          name: 'cursor',
          in: 'query',
          required: false,
          description: '前のページの `nextCursor`（省略すると先頭から）',
          schema: { $ref: '#/components/schemas/cursor' },
          explode: false,
        },
      }).exactOptional(),
      rows: RowsSchema.openapi({
        param: {
          name: 'rows',
          in: 'query',
          required: true,
          description: '1 ページの件数（1〜50）',
          schema: { $ref: '#/components/schemas/rows' },
          explode: false,
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: PostPageSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const postPostsRoute = createRoute({
  method: 'post',
  path: '/posts',
  tags: ['posts'],
  description:
    '投稿を作成する。認証必須。text か img のどちらかが必要（なければ 400）。\n本文の `@ユーザー名` のうち実在するユーザーをメンションとして記録し、自分以外には通知を送る。\nメンションが 10 人を超える本文は 422。',
  operationId: 'createPost',
  request: {
    body: {
      content: {
        'multipart/form-data': {
          schema: CreatePostRequestSchema,
          encoding: { text: { contentType: 'text/plain' } },
        },
      },
      required: true,
    },
  },
  responses: {
    201: { description: '作成した投稿', content: { 'application/json': { schema: PostSchema } } },
    400: {
      description: '400 Bad Request（`application/problem+json`）',
      content: { 'application/problem+json': { schema: BadRequestProblemSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getPostsPostIdRoute = createRoute({
  method: 'get',
  path: '/posts/{postId}',
  tags: ['posts'],
  description: '投稿を 1 件取得する。',
  operationId: 'readPost',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: '取得する投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: PostSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const deletePostsPostIdRoute = createRoute({
  method: 'delete',
  path: '/posts/{postId}',
  tags: ['posts'],
  description: '投稿を削除する。投稿者本人のみ（それ以外は 403）。認証必須。',
  operationId: 'deletePost',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: '削除する投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
  },
  responses: {
    204: { description: '投稿を削除した（本文なし）' },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    403: {
      description: '403 Forbidden（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ForbiddenProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const putPostsPostIdRepostRoute = createRoute({
  method: 'put',
  path: '/posts/{postId}/repost',
  tags: ['posts'],
  description: '投稿をリポストする（冪等）。リポスト済みでも 200。認証必須。',
  operationId: 'createRepost',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: 'リポストする投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'リポストした投稿',
      content: { 'application/json': { schema: PostSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const deletePostsPostIdRepostRoute = createRoute({
  method: 'delete',
  path: '/posts/{postId}/repost',
  tags: ['posts'],
  description: 'リポストを取り消す（冪等）。リポストしていなくても 200。認証必須。',
  operationId: 'deleteRepost',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: 'リポストを取り消す投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'リポストを取り消した投稿',
      content: { 'application/json': { schema: PostSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const putPostsPostIdLikeRoute = createRoute({
  method: 'put',
  path: '/posts/{postId}/like',
  tags: ['posts'],
  description:
    '投稿にいいねする（冪等）。いいね済みでも 200。認証必須。\n自分以外の投稿なら、投稿者に通知（type = like）を送る（同じ投稿へのいいねの通知は 1 人につき 1 件）。',
  operationId: 'createLike',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: 'いいねする投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
  },
  responses: {
    200: { description: 'いいねした投稿', content: { 'application/json': { schema: PostSchema } } },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const deletePostsPostIdLikeRoute = createRoute({
  method: 'delete',
  path: '/posts/{postId}/like',
  tags: ['posts'],
  description: 'いいねを取り消す（冪等）。いいねしていなくても 200。認証必須。',
  operationId: 'deleteLike',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: 'いいねを取り消す投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'いいねを取り消した投稿',
      content: { 'application/json': { schema: PostSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const putPostsPostIdBookmarkRoute = createRoute({
  method: 'put',
  path: '/posts/{postId}/bookmark',
  tags: ['posts'],
  description:
    '投稿をブックマークする（冪等）。ブックマーク済みでも 200。認証必須。\nブックマークは本人にしか見えず、投稿者に通知も送らない。一覧は `GET /posts?feed=bookmarks`。',
  operationId: 'createBookmark',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: 'ブックマークする投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'ブックマークした投稿',
      content: { 'application/json': { schema: PostSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const deletePostsPostIdBookmarkRoute = createRoute({
  method: 'delete',
  path: '/posts/{postId}/bookmark',
  tags: ['posts'],
  description: 'ブックマークを外す（冪等）。ブックマークしていなくても 200。認証必須。',
  operationId: 'deleteBookmark',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: 'ブックマークを外す投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'ブックマークを外した投稿',
      content: { 'application/json': { schema: PostSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getPostsPostIdCommentsRoute = createRoute({
  method: 'get',
  path: '/posts/{postId}/comments',
  tags: ['posts'],
  description:
    '投稿へのコメントの一覧（新しい順、ページング）。認証必須。投稿がなければ 404。\n`x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。',
  operationId: 'readComments',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: 'コメントを一覧する投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
    query: z.object({
      cursor: CursorSchema.openapi({
        param: {
          name: 'cursor',
          in: 'query',
          required: false,
          description: '前のページの `nextCursor`（省略すると先頭から）',
          schema: { $ref: '#/components/schemas/cursor' },
          explode: false,
        },
      }).exactOptional(),
      rows: RowsSchema.openapi({
        param: {
          name: 'rows',
          in: 'query',
          required: true,
          description: '1 ページの件数（1〜50）',
          schema: { $ref: '#/components/schemas/rows' },
          explode: false,
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: CommentPageSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const postPostsPostIdCommentsRoute = createRoute({
  method: 'post',
  path: '/posts/{postId}/comments',
  tags: ['posts'],
  description:
    '投稿にコメントする。認証必須。投稿がなければ 404。\n自分以外の投稿なら、投稿者に通知（type = comment）を送る（同じ投稿へのコメントの通知は 1 人につき 1 件）。',
  operationId: 'createComment',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: 'コメントする投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
    }),
    body: {
      content: { 'application/json': { schema: CreateCommentRequestSchema } },
      required: true,
    },
  },
  responses: {
    201: {
      description: '作成したコメント',
      content: { 'application/json': { schema: CommentSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const deletePostsPostIdCommentsCommentIdRoute = createRoute({
  method: 'delete',
  path: '/posts/{postId}/comments/{commentId}',
  tags: ['posts'],
  description:
    'コメントを削除する。コメントを書いた本人のみ（それ以外は 403）。認証必須。\nコメントがない・その投稿へのコメントでなければ 404。',
  operationId: 'deleteComment',
  request: {
    params: z.object({
      postId: PostIdSchema.openapi({
        param: {
          name: 'postId',
          in: 'path',
          required: true,
          description: 'コメントされた投稿の ID',
          schema: { $ref: '#/components/schemas/postId' },
        },
      }),
      commentId: CommentIdSchema.openapi({
        param: {
          name: 'commentId',
          in: 'path',
          required: true,
          description: '削除するコメントの ID',
          schema: { $ref: '#/components/schemas/commentId' },
        },
      }),
    }),
  },
  responses: {
    204: { description: 'コメントを削除した（本文なし）' },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    403: {
      description: '403 Forbidden（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ForbiddenProblemSchema } },
    },
    404: {
      description: '404 Not Found（`application/problem+json`）',
      content: { 'application/problem+json': { schema: NotFoundProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getNotificationsRoute = createRoute({
  method: 'get',
  path: '/notifications',
  tags: ['notifications'],
  description: '自分宛ての通知（新しい順、ページング）。認証必須。',
  operationId: 'readNotifications',
  request: {
    query: z.object({
      cursor: CursorSchema.openapi({
        param: {
          name: 'cursor',
          in: 'query',
          required: false,
          description: '前のページの `nextCursor`（省略すると先頭から）',
          schema: { $ref: '#/components/schemas/cursor' },
          explode: false,
        },
      }).exactOptional(),
      rows: RowsSchema.openapi({
        param: {
          name: 'rows',
          in: 'query',
          required: true,
          description: '1 ページの件数（1〜50）',
          schema: { $ref: '#/components/schemas/rows' },
          explode: false,
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: NotificationPageSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const deleteNotificationsRoute = createRoute({
  method: 'delete',
  path: '/notifications',
  tags: ['notifications'],
  description: '自分宛ての通知をすべて削除する。認証必須（冪等）。',
  operationId: 'deleteNotifications',
  responses: {
    204: { description: '通知をすべて削除した（本文なし）' },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const postNotificationsReadRoute = createRoute({
  method: 'post',
  path: '/notifications/read',
  tags: ['notifications'],
  description: '自分宛ての通知をすべて既読にする（冪等）。認証必須。',
  operationId: 'updateNotificationsRead',
  responses: {
    204: { description: '通知をすべて既読にした（本文なし）' },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
    503: {
      description: '503 Service Unavailable（`application/problem+json`）',
      content: { 'application/problem+json': { schema: ServiceUnavailableProblemSchema } },
    },
  },
} as const)

export const getMediaPrefixFilenameRoute = createRoute({
  method: 'get',
  path: '/media/{prefix}/{filename}',
  tags: ['media'],
  description: '投稿画像・アバター・カバー画像を R2 から配信する。キーは prefix/filename。',
  operationId: 'readMedia',
  request: {
    params: z.object({
      prefix: MediaPrefixSchema.openapi({
        param: {
          name: 'prefix',
          in: 'path',
          required: true,
          description: '画像の種類（posts / avatars / covers）',
          schema: { $ref: '#/components/schemas/MediaPrefix' },
        },
      }),
      filename: z
        .cuid2()
        .openapi({
          param: {
            name: 'filename',
            in: 'path',
            required: true,
            description:
              'R2 オブジェクトキーの後半。アップロード時に発行した cuid2（英数字 24 文字）に限る。\n配信は認証なしだが、`/` と `.` を許さないことで prefix の越境とパストラバーサルを境界で防ぐ。',
            schema: { type: 'string', format: 'cuid2' },
            'x-error-message': 'メディアキーの形式が正しくありません',
          },
        }),
    }),
  },
  responses: {
    200: {
      description: '画像のバイナリ',
      content: {
        'application/octet-stream': {
          schema: z.file().openapi({ type: 'string', format: 'binary' }),
        },
      },
    },
    404: { description: '画像が見つからない（本文なし）。R2 にそのキーのオブジェクトが無いとき。' },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
  },
  security: [{}],
} as const)

export const getLinkPreviewRoute = createRoute({
  method: 'get',
  path: '/link-preview',
  tags: ['link-preview'],
  description:
    'プレビューカード用に URL の Open Graph メタデータを取得する（認証必須・ベストエフォート）。\nサーバーは取得した HTML（2MB まで）から正規表現でメタタグを抜き出し、文字列は 300 文字までにする。\nフロントは結果をクエリキャッシュに短時間保持する。\nhttp(s) で始まらない URL は 422、内部向けの宛先（SSRF 対策）は 400。取得に失敗しても空のメタデータに\n畳み込んで 200 を返す。1 人のユーザーが 60 秒に 30 回を超えると 429。',
  operationId: 'readLinkPreview',
  request: {
    query: z.object({
      url: z
        .string()
        .regex(/^https?:\/\//)
        .max(2048)
        .openapi({
          param: {
            name: 'url',
            in: 'query',
            required: true,
            description:
              'メタデータを取得する http(s) の URL（http(s) で始まらなければ入口で 422）',
            schema: { type: 'string', pattern: '^https?://', maxLength: 2048 },
            explode: false,
          },
        }),
    }),
  },
  responses: {
    200: {
      description: 'The request has succeeded.',
      content: { 'application/json': { schema: LinkPreviewSchema } },
    },
    400: {
      description: '400 Bad Request（`application/problem+json`）',
      content: { 'application/problem+json': { schema: BadRequestProblemSchema } },
    },
    401: {
      description: '401 Unauthorized（`application/problem+json`）',
      content: { 'application/problem+json': { schema: UnauthorizedProblemSchema } },
    },
    422: {
      description:
        '422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す',
      content: { 'application/problem+json': { schema: ValidationProblemSchema } },
    },
    429: {
      description:
        '429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける',
      content: { 'application/problem+json': { schema: TooManyRequestsProblemSchema } },
    },
    500: {
      description: '500 Internal Server Error（`application/problem+json`）',
      content: { 'application/problem+json': { schema: InternalServerProblemSchema } },
    },
  },
} as const)
