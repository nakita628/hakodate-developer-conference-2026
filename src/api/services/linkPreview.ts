import { Effect, Stream } from 'effect'
import * as z from 'zod'

import {
  LINK_PREVIEW_CACHE_TTL_SEC,
  LINK_PREVIEW_MAX_BYTES,
  LINK_PREVIEW_USER_AGENT,
} from '@/api/constants'
import { StorageError } from '@/api/errors'
import { LinkPreviewSchema } from '@/api/routes'

const ReadLinkPageInput = z
  .object({
    url: z.string().meta({
      description:
        '取得するページの URL（http(s) で内部向けの宛先でないことは usecase で確認済み）。',
      example: 'https://example.com/article',
    }),
    signal: z.custom<AbortSignal>().meta({
      description:
        '取得全体のタイムアウト。usecase が AbortSignal.timeout で作り、リダイレクトの各ホップで共有する。',
    }),
  })
  .readonly()
  .meta({
    description: '外部のページを 1 回取得する入力',
    example: { url: 'https://example.com/article' },
  })

/**
 * 外部のページを 1 回だけ取得する（ネットワーク）。D1 にも R2 にも触れないので、ER 図の代わりに処理の流れを図にする。
 *
 * `redirect: 'manual'` で取得し、リダイレクトは追わずに Location を返す（追うかどうか・宛先が安全かの判断は
 * usecase）。2xx 以外・HTML 以外・上限を超える本文は body を null にする（ベストエフォート）。
 * 本文は文字列にせず、バイト列と Content-Type のまま返す（文字コードで読み分けるのは domain の makeHtmlText）。
 * タイムアウトや通信失敗などの例外は StorageError に畳む。
 *
 * ```mermaid
 * flowchart LR
 *   F[fetch<br/>redirect:manual] --> Q{ステータス}
 *   Q -->|3xx| R[redirect + Location]
 *   Q -->|2xx かつ HTML| B[本文を 2MB まで読む] --> P[page + body + contentType]
 *   Q -->|それ以外| N[page + null]
 *   B -->|2MB 超| N
 *   F -.->|タイムアウト・通信失敗| E[StorageError]
 * ```
 *
 * @param input.url - 取得するページの URL（http(s) で内部向けの宛先でないことは usecase で確認済み）
 * @param input.signal - 取得全体のタイムアウト（リダイレクトの各ホップで共有する）
 * @returns `{ kind: 'redirect', location }`（Location がなければ null）か `{ kind: 'page', body, contentType }`
 *   （body は読めなければ null）を返す Effect
 * @throws StorageError fetch や本文の読み込みが例外を投げたとき（usecase が空のメタデータに畳むので、HTTP のエラーにはならない）
 */
export function readLinkPage(input: z.infer<typeof ReadLinkPageInput>) {
  const { url, signal } = input
  return Effect.gen(function* () {
    const res = yield* Effect.tryPromise({
      try: () =>
        fetch(url, {
          signal,
          redirect: 'manual',
          headers: { 'User-Agent': LINK_PREVIEW_USER_AGENT, Accept: 'text/html' },
        }),
      catch: (cause) => new StorageError({ cause }),
    })
    if (res.status >= 300 && res.status < 400) {
      return { kind: 'redirect', location: res.headers.get('location') } as const
    }
    const contentType = res.headers.get('content-type') ?? ''
    const contentLength = Number(res.headers.get('content-length') ?? '0')
    if (!res.ok || !contentType.includes('text/html') || contentLength > LINK_PREVIEW_MAX_BYTES) {
      return { kind: 'page', body: null, contentType } as const
    }
    const { body } = res
    if (body === null) return { kind: 'page', body: new Uint8Array(0), contentType } as const
    // Content-Length は信用せず、実際に読んだバイト数を数える。上限を超えたチャンクを読んだ時点で
    // 読むのをやめる（残りのストリームはキャンセルされる）。
    const reads = yield* Stream.fromReadableStream({
      evaluate: () => body,
      onError: (cause) => new StorageError({ cause }),
    }).pipe(
      Stream.filter((chunk: unknown) => chunk instanceof Uint8Array),
      Stream.mapAccum(
        () => 0,
        (total, chunk) => {
          const next = total + chunk.byteLength
          return [next, [{ total: next, chunk } as const]] as const
        },
      ),
      Stream.takeUntil((read) => read.total > LINK_PREVIEW_MAX_BYTES),
      Stream.runCollect,
    )
    if ((reads.at(-1)?.total ?? 0) > LINK_PREVIEW_MAX_BYTES)
      return { kind: 'page', body: null, contentType } as const
    const bytes = yield* Effect.promise(() =>
      new Blob(reads.map((read) => new Uint8Array(read.chunk))).arrayBuffer(),
    )
    return { kind: 'page', body: new Uint8Array(bytes), contentType } as const
  })
}

const ReadLinkPreviewCacheInput = z
  .object({
    url: z.string().meta({
      description: 'プレビューを作るページの URL（キャッシュのキー）。',
      example: 'https://example.com/article',
    }),
  })
  .readonly()
  .meta({
    description: 'キャッシュしたリンクプレビューを読む入力',
    example: { url: 'https://example.com/article' },
  })

/**
 * Cache API（`caches.open('link-preview')`）から、この URL のリンクプレビューを読む。D1 にも R2 にも触れないので、
 * ER 図の代わりに処理の流れを図にする。キャッシュはデータセンターごとで、{@link LINK_PREVIEW_CACHE_TTL_SEC} 秒で消える。
 *
 * ```mermaid
 * flowchart LR
 *   K[url] --> M[cache.match]
 *   M -->|ある| P[LinkPreviewSchema.parse] --> R[LinkPreview]
 *   M -->|ない| U[undefined]
 *   M -.->|失敗・形が違う| E[StorageError]
 * ```
 *
 * @param input.url - プレビューを作るページの URL
 * @returns キャッシュしたリンクプレビュー（なければ undefined）を返す Effect
 * @throws StorageError Cache API の読み込みが失敗した、または中身の形が違うとき（usecase がログに残し、キャッシュなしで続ける）
 */
export function readLinkPreviewCache(input: z.infer<typeof ReadLinkPreviewCacheInput>) {
  const key = `https://link-preview.cache.internal/${encodeURIComponent(input.url)}`
  return Effect.tryPromise({
    try: async () => {
      const cache = await caches.open('link-preview')
      const cached = await cache.match(key)
      return cached === undefined ? undefined : LinkPreviewSchema.parse(await cached.json())
    },
    catch: (cause) => new StorageError({ cause }),
  })
}

const CreateLinkPreviewCacheInput = z
  .object({
    url: z.string().meta({
      description: 'プレビューを作ったページの URL（キャッシュのキー）。',
      example: 'https://example.com/article',
    }),
    preview: LinkPreviewSchema,
  })
  .readonly()
  .meta({
    description: 'リンクプレビューをキャッシュに残す入力',
    example: {
      url: 'https://example.com/article',
      preview: {
        url: 'https://example.com/article',
        title: '記事',
        description: null,
        image: null,
        siteName: null,
      },
    },
  })

/**
 * リンクプレビューを Cache API（`caches.open('link-preview')`）に {@link LINK_PREVIEW_CACHE_TTL_SEC} 秒残す。
 * D1 にも R2 にも触れないので、ER 図の代わりに処理の流れを図にする。
 *
 * ```mermaid
 * flowchart LR
 *   P[url + preview] --> R[Response（JSON、Cache-Control: max-age）] --> C[cache.put]
 *   C -.->|失敗| E[StorageError]
 * ```
 *
 * @param input.url - プレビューを作ったページの URL
 * @param input.preview - 残すリンクプレビュー
 * @returns 何も返さない Effect
 * @throws StorageError Cache API への書き込みが失敗したとき（usecase がログに残して続ける）
 */
export function createLinkPreviewCache(input: z.infer<typeof CreateLinkPreviewCacheInput>) {
  const key = `https://link-preview.cache.internal/${encodeURIComponent(input.url)}`
  return Effect.tryPromise({
    try: async () => {
      const cache = await caches.open('link-preview')
      await cache.put(
        key,
        Response.json(input.preview, {
          headers: { 'Cache-Control': `max-age=${LINK_PREVIEW_CACHE_TTL_SEC}` },
        }),
      )
    },
    catch: (cause) => new StorageError({ cause }),
  })
}
