import { Effect, Result } from 'effect'
import * as z from 'zod'

import {
  LINK_PREVIEW_MAX_REDIRECTS,
  LINK_PREVIEW_TIMEOUT_MS,
  RATE_LIMIT_RETRY_AFTER_SEC,
} from '@/api/constants'
import * as LinkPreviewDomain from '@/api/domain'
import { BadRequestError, type StorageError, TooManyRequestsError } from '@/api/errors'
import * as LinkPreviewService from '@/api/services'
import * as RateLimitService from '@/api/services'

const ReadLinkPreviewInput = z
  .object({
    url: z.string().meta({
      description: 'プレビューを作るページの URL。',
      example: 'https://example.com/article',
    }),
    userId: z.string().meta({
      description: 'プレビューを求めたユーザーの ID。ユーザーごとにレート制限する。',
      example: 'tz4a98xxat96iws9zmbrgj3a',
    }),
  })
  .readonly()
  .meta({
    description: 'リンクプレビューを作る入力',
    example: { url: 'https://example.com/article', userId: 'tz4a98xxat96iws9zmbrgj3a' },
  })

const FollowedPage = z
  .object({
    url: z.string().meta({
      description: '最後に取得したページの URL（リダイレクトをたどった先）。',
      example: 'https://example.com/article',
    }),
    body: z.instanceof(Uint8Array).nullable().meta({
      description:
        '取得できたページの本文（バイト列）。2xx 以外・HTML 以外・大きすぎるときは null。',
    }),
    contentType: z.string().meta({
      description: '取得できたページの Content-Type（文字コードの判定に使う）。',
      example: 'text/html; charset=utf-8',
    }),
  })
  .readonly()
  .meta({
    description: 'リダイレクトをたどり終えて取得したページ',
    example: { url: 'https://example.com/article', body: null, contentType: 'text/html' },
  })

/**
 * URL の Open Graph メタデータを取得し、カード用の LinkPreview を返す（ベストエフォート）。
 * http(s) 以外の URL と内部向けの宛先（SSRF 対策）は BadRequestError（→ 400）、1 人のユーザーが
 * 60 秒に 30 回を超えたら TooManyRequestsError（→ 429）で失敗させる。
 * 取得の失敗（StorageError）はログに残して空のメタデータに畳み、200 のまま返す。フロントエンドは
 * title と image がどちらもなければカードを描かず、ただのリンクとして残す。
 *
 * ページを読めたときの結果は、URL ごとに 1 日キャッシュ（Cache API）に残し、次からは取りに行かない。
 * 一時的な失敗で空の結果を覚えないよう、読めなかったときは残さない。キャッシュの読み書きに失敗したら、
 * ログに残してキャッシュなしで続ける。本文は、ページの文字コード（Shift_JIS・EUC-JP など）で読む。
 *
 * ```mermaid
 * sequenceDiagram
 *   participant U as readLinkPreview
 *   participant R as RateLimitService
 *   participant D as LinkPreviewDomain
 *   participant S as LinkPreviewService (network)
 *   U->>R: readRateLimit（linkPreview、userId）
 *   alt 上限を超えた
 *     R-->>U: false
 *     Note over U: TooManyRequestsError
 *   end
 *   U->>D: readUrlSafety(url)
 *   alt http(s) でない / 内部向けの宛先
 *     D-->>U: false
 *     Note over U: BadRequestError
 *   else 安全な外部の宛先
 *     U->>S: readLinkPreviewCache(url)
 *     alt キャッシュにある
 *       S-->>U: LinkPreview（そのまま返す）
 *     end
 *     loop 最大 5 回のリダイレクト（全体で 5 秒）
 *       U->>S: readLinkPage
 *       alt 3xx
 *         S-->>U: Location
 *         Note over U: makeAbsoluteUrl と readUrlSafety で次の宛先を検証<br/>（Location がない・安全でない・上限超えは空のメタデータ）
 *       else HTML
 *         S-->>U: body（バイト列）+ Content-Type
 *       else 2xx 以外 / HTML 以外 / 2MB 超
 *         S-->>U: null（空のメタデータ）
 *       else タイムアウト・通信失敗
 *         S-->>U: StorageError
 *         Note over U: ログに残して空のメタデータに畳む
 *       end
 *     end
 *     U->>D: makeHtmlText(body, Content-Type)
 *     Note over D: charset（ヘッダー → <meta>）で文字列に戻す
 *     U->>D: makeLinkPreviewMeta(html, 最後のページの URL)
 *     Note over D: og:image を絶対 URL に解決し、http(s) で内部向けでないものだけを残す
 *     U->>S: createLinkPreviewCache(url, LinkPreview)
 *   end
 * ```
 *
 * @param input.url - プレビューを作るページの URL
 * @param input.userId - プレビューを求めたユーザーの ID（レート制限のキー）
 * @returns LinkPreview（url / title / description / image / siteName。取れない項目は null）
 * @throws TooManyRequestsError 1 人のユーザーが 60 秒に 30 回を超えたとき（→ 429）
 * @throws BadRequestError URL が http(s) でない、または内部向けの宛先を指すとき（→ 400）
 */
export function readLinkPreview(input: z.infer<typeof ReadLinkPreviewInput>) {
  const { url, userId } = input
  return Effect.gen(function* () {
    const allowed = yield* RateLimitService.readRateLimit({ limiter: 'linkPreview', key: userId })
    if (!allowed) {
      return yield* Effect.fail(
        new TooManyRequestsError({
          message: 'リンクプレビューの取得が多すぎます。しばらく待ってから再度お試しください。',
          retryAfterSec: RATE_LIMIT_RETRY_AFTER_SEC,
        }),
      )
    }
    if (!LinkPreviewDomain.readUrlSafety({ raw: url })) {
      return yield* Effect.fail(new BadRequestError({ message: 'URL の形式が正しくありません' }))
    }
    // タイムアウトは Effect を実行した時点から数える。
    const signal = AbortSignal.timeout(LINK_PREVIEW_TIMEOUT_MS)

    const cached = yield* Effect.result(LinkPreviewService.readLinkPreviewCache({ url }))
    if (Result.isFailure(cached)) {
      yield* Effect.logWarning('link preview cache read failed', cached.failure.cause)
    } else if (cached.success !== undefined) {
      return cached.success
    }

    const follow = (
      current: string,
      hop: number,
    ): Effect.Effect<z.infer<typeof FollowedPage> | null, StorageError> =>
      Effect.gen(function* () {
        const fetched = yield* LinkPreviewService.readLinkPage({ url: current, signal })
        if (fetched.kind === 'page') {
          return { url: current, body: fetched.body, contentType: fetched.contentType } as const
        }
        if (fetched.location === null || hop === LINK_PREVIEW_MAX_REDIRECTS) return null
        const next = LinkPreviewDomain.makeAbsoluteUrl({ raw: fetched.location, base: current })
        if (next === null || !LinkPreviewDomain.readUrlSafety({ raw: next })) return null
        return yield* follow(next, hop + 1)
      })
    const followed = yield* Effect.result(follow(url, 0))
    if (Result.isFailure(followed)) {
      yield* Effect.logWarning('link preview fetch failed', followed.failure.cause)
    }
    const page = Result.isSuccess(followed) ? followed.success : null
    if (page === null || page.body === null) {
      return { url, title: null, description: null, image: null, siteName: null } as const
    }
    const html = LinkPreviewDomain.makeHtmlText({ body: page.body, contentType: page.contentType })
    const preview = {
      url,
      ...LinkPreviewDomain.makeLinkPreviewMeta({ html, url: page.url }),
    } as const
    yield* LinkPreviewService.createLinkPreviewCache({ url, preview }).pipe(
      Effect.catch((error) => Effect.logWarning('link preview cache write failed', error.cause)),
    )
    return preview
  })
}
