import * as z from 'zod'

const ReadUrlSafetyInput = z
  .object({
    raw: z.string().meta({
      description: '検証する URL 文字列。',
      example: 'https://example.com/article',
    }),
  })
  .readonly()
  .meta({
    description: 'リンクプレビューで取得してよい宛先かを判定する入力',
    example: { raw: 'https://example.com/article' },
  })

/**
 * 内部向け・特殊用途の IPv4 の範囲。`[第 1 オクテットの最小, 最大, 第 2 オクテットの最小, 最大]`。
 * 0.0.0.0/8・10/8・127/8（ループバック）・100.64/10（CGNAT）・169.254/16（リンクローカル）・
 * 172.16/12・192.168/16・198.18/15（ベンチマーク用）・224.0.0.0 以上（マルチキャスト・予約済み・ブロードキャスト）。
 */
const INTERNAL_IPV4_RANGES = [
  [0, 0, 0, 255],
  [10, 10, 0, 255],
  [127, 127, 0, 255],
  [100, 100, 64, 127],
  [169, 169, 254, 254],
  [172, 172, 16, 31],
  [192, 192, 168, 168],
  [198, 198, 18, 19],
  [224, 255, 0, 255],
] as const

/**
 * 内部向け・特殊用途の IPv6 のパターン（URL パーサが正規化した、角括弧なしの表記に当てる）。
 * ループバック（::1）・未指定（::）・ULA（fc00::/7）・リンクローカル（fe80::/10）・
 * IPv4 射影（::ffff:）・IPv4 互換（::7f00:1 など）・NAT64（64:ff9b::/96）。
 */
const INTERNAL_IPV6_PATTERNS = [
  /^::1?$/u,
  /^f[cd]/u,
  /^fe[89ab]/u,
  /^::ffff:/u,
  /^::[0-9a-f]{1,4}:/u,
  /^64:ff9b:/u,
] as const

/**
 * SSRF 対策。http(s) だけを許可し、内部向けの宛先（localhost・内部ドメイン・内部向けの IP アドレス）を拒否する。
 * ネットワークには触れない純粋関数（URL を文字列として検査するだけ）。
 *
 * ホスト名を「IPv6 リテラル」「IPv4 リテラル」「ドメイン名」に分けてから判定する。IP の範囲の判定は
 * リテラルにだけ当てるので、`fc2.com` や `10.example.com` のようなドメイン名を誤って拒否しない。
 * WHATWG の URL パーサは `0x7f000001` や `127.1` を `127.0.0.1` に正規化するので、表記を変えた回避も防げる。
 *
 * ドメイン名がどの IP に解決されるかは見ない（純粋関数なので DNS を引かない）。内部 IP に解決される
 * ドメイン（DNS リバインディングなど）は、Workers の fetch が解決済み IP を固定できないため残存リスクとして残る。
 *
 * @param input.raw - 検証する URL 文字列
 * @returns 取得しても安全な外部の宛先なら true
 * @example
 * ```ts
 * readUrlSafety({ raw: 'https://example.com/article' }) // => true
 * readUrlSafety({ raw: 'https://fc2.com/' }) // => true（ドメイン名は IP の範囲で判定しない）
 * readUrlSafety({ raw: 'ftp://example.com/' }) // => false（http(s) 以外）
 * readUrlSafety({ raw: 'http://192.168.0.1/' }) // => false（プライベート IP）
 * readUrlSafety({ raw: 'http://[::ffff:127.0.0.1]/' }) // => false（IPv4 射影）
 * ```
 */
export function readUrlSafety(input: z.infer<typeof ReadUrlSafetyInput>) {
  const { raw } = input
  if (!URL.canParse(raw)) return false
  const url = new URL(raw)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  // 末尾のドット（`localhost.`）は同じホストを指すので取り除いてから判定する。
  const host = url.hostname.toLowerCase().replace(/\.$/u, '')

  if (host.startsWith('[') && host.endsWith(']')) {
    const ipv6 = host.slice(1, -1)
    return !INTERNAL_IPV6_PATTERNS.some((pattern) => pattern.test(ipv6))
  }

  const ipv4 = /^(\d+)\.(\d+)\.\d+\.\d+$/u.exec(host)
  if (ipv4 !== null) {
    const first = Number(ipv4[1])
    const second = Number(ipv4[2])
    return !INTERNAL_IPV4_RANGES.some(
      ([firstMin, firstMax, secondMin, secondMax]) =>
        first >= firstMin && first <= firstMax && second >= secondMin && second <= secondMax,
    )
  }

  return (
    host !== '' &&
    host !== 'localhost' &&
    !host.endsWith('.localhost') &&
    !host.endsWith('.local') &&
    !host.endsWith('.internal')
  )
}

const MakeAbsoluteUrlInput = z
  .object({
    raw: z.string().meta({
      description: '解決する URL 文字列（相対でもよい）。',
      example: '/og.png',
    }),
    base: z.string().meta({
      description: '解決の基準になるページの URL。',
      example: 'https://example.com/posts/1',
    }),
  })
  .readonly()
  .meta({
    description: '相対 URL を絶対 URL に解決する入力',
    example: { raw: '/og.png', base: 'https://example.com/posts/1' },
  })

/**
 * 相対 URL を基準 URL に対して解決する（og:image やリダイレクトの Location は相対のことがある）。
 * 不正なら null。ネットワークには触れない純粋関数。
 *
 * @param input.raw - 解決する URL 文字列（相対でもよい）
 * @param input.base - 解決の基準になるページの URL
 * @returns 絶対 URL。解決できなければ null
 * @example
 * ```ts
 * makeAbsoluteUrl({ raw: '/og.png', base: 'https://example.com/posts/1' })
 * // => 'https://example.com/og.png'
 * makeAbsoluteUrl({ raw: 'https://cdn.example.com/a.png', base: 'https://example.com/' })
 * // => 'https://cdn.example.com/a.png'
 * ```
 */
export function makeAbsoluteUrl(input: z.infer<typeof MakeAbsoluteUrlInput>) {
  const { raw, base } = input
  return URL.canParse(raw, base) ? new URL(raw, base).href : null
}

/** HTML の文字参照のうち、メタデータに現れやすい名前付きのもの。 */
/**
 * 読み分ける文字コードの名前（WHATWG Encoding Standard のラベル）。日本語のサイトで使われる UTF-8・Shift_JIS・
 * EUC-JP・ISO-2022-JP と、Latin-1 系。ここにない名前は UTF-8 として読む（TextDecoder は知らない名前で例外を投げる）。
 */
const CHARSET_LABELS: ReadonlySet<string> = new Set([
  'utf8',
  'unicode-1-1-utf-8',
  'shift_jis',
  'shift-jis',
  'sjis',
  'x-sjis',
  'ms_kanji',
  'ms932',
  'windows-31j',
  'csshiftjis',
  'euc-jp',
  'x-euc-jp',
  'cseucpkdfmtjapanese',
  'iso-2022-jp',
  'csiso2022jp',
  'iso-8859-1',
  'latin1',
  'us-ascii',
  'ascii',
  'windows-1252',
])

const MakeHtmlTextInput = z
  .object({
    body: z.instanceof(Uint8Array).meta({ description: '取得したページの本文（バイト列）。' }),
    contentType: z.string().meta({
      description: 'レスポンスの Content-Type。charset があればその文字コードで読む。',
      example: 'text/html; charset=Shift_JIS',
    }),
  })
  .readonly()
  .meta({ description: 'ページの本文を文字列に戻す入力' })

/**
 * 取得したページの本文（バイト列）を、ページの文字コードで文字列に戻す。日本語のサイトには Shift_JIS や
 * EUC-JP のページがあり、常に UTF-8 として読むとタイトルが文字化けする。
 *
 * 文字コードは、Content-Type の charset、本文の先頭 1024 バイトにある `<meta charset>`（`http-equiv` の
 * `charset=` も）の順に探し、どちらもなければ UTF-8 とする。{@link CHARSET_LABELS} にない名前も UTF-8 で読む。
 *
 * @param input.body - 取得したページの本文（バイト列）
 * @param input.contentType - レスポンスの Content-Type
 * @returns ページの HTML（文字列）
 * @example
 * ```ts
 * makeHtmlText({
 *   body: new Uint8Array([0x82, 0xa0]),
 *   contentType: 'text/html; charset=Shift_JIS',
 * })
 * // => 'あ'
 * ```
 */
export function makeHtmlText(input: z.infer<typeof MakeHtmlTextInput>) {
  const { body, contentType } = input
  const fromHeader = /charset\s*=\s*"?([\w.:-]+)/iu.exec(contentType)?.[1]
  const head = new TextDecoder('windows-1252').decode(body.subarray(0, 1024))
  const fromMeta = /<meta\b[^<>]*?charset\s*=\s*["']?\s*([\w.:-]+)/iu.exec(head)?.[1]
  const label = (fromHeader ?? fromMeta ?? 'utf8').toLowerCase().replace(/^utf-8$/u, 'utf8')
  return new TextDecoder(CHARSET_LABELS.has(label) ? label : 'utf8').decode(body)
}

const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', '\u00a0'],
] as const)

const DecodeEntitiesInput = z
  .object({
    text: z.string().meta({
      description: '文字参照を含むかもしれない、HTML から取り出した文字列。',
      example: 'Tom &amp; Jerry',
    }),
  })
  .readonly()
  .meta({
    description: 'HTML の文字参照を文字に戻す入力',
    example: { text: 'Tom &amp; Jerry' },
  })

/** `&amp;` / `&#39;` / `&#x27;` などの文字参照を文字に戻す。知らない名前と範囲外の番号はそのまま残す。 */
function decodeEntities(input: z.infer<typeof DecodeEntitiesInput>) {
  return input.text.replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (match, ref: string) => {
    if (ref.startsWith('#')) {
      const code =
        ref[1] === 'x' || ref[1] === 'X'
          ? Number.parseInt(ref.slice(2), 16)
          : Number.parseInt(ref.slice(1), 10)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    return NAMED_ENTITIES.get(ref.toLowerCase()) ?? match
  })
}

/** title / description / siteName の最大の文字数。外部のページの長い文字列を、そのまま応答に入れない。 */
const MAX_TEXT_LENGTH = 300

const TruncateTextInput = z
  .object({
    text: z.string().meta({
      description: 'HTML から取り出した文字列。長さに上限はない。',
      example: 'とても長いページの説明…',
    }),
  })
  .readonly()
  .meta({
    description: '文字列を MAX_TEXT_LENGTH 文字までに切る入力',
    example: { text: 'とても長いページの説明…' },
  })

/**
 * 文字列を {@link MAX_TEXT_LENGTH} 文字（見た目の 1 文字＝書記素）までに切る。絵文字などの途中では切らない。
 * 長い入力を丸ごと分割しないよう、先に余裕を持った長さで切ってから分割し、その境目で欠けた 1 文字は捨てる。
 */
function truncateText(input: z.infer<typeof TruncateTextInput>) {
  const head = input.text.slice(0, MAX_TEXT_LENGTH * 16)
  const graphemes = Array.from(
    new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(head),
    (part) => part.segment,
  )
  const whole = head.length === input.text.length ? graphemes : graphemes.slice(0, -1)
  return whole.slice(0, MAX_TEXT_LENGTH).join('')
}

const MakeLinkPreviewMetaInput = z
  .object({
    html: z.string().meta({
      description: '取得したページの HTML。',
      example:
        '<html><head><title>記事</title><meta property="og:image" content="/og.png"></head></html>',
    }),
    url: z.string().meta({
      description:
        'HTML を取得したページの URL（リダイレクトをたどったあとの URL）。相対の og:image の基準にする。',
      example: 'https://example.com/posts/1',
    }),
  })
  .readonly()
  .meta({
    description: 'HTML から Open Graph メタデータを取り出す入力',
    example: { html: '<title>記事</title>', url: 'https://example.com/posts/1' },
  })

/**
 * HTML から Open Graph メタデータ（title / description / image / siteName）を取り出す。
 * ネットワークには触れない純粋関数。
 *
 * `<meta property|name=… content=…>` を文書の先頭から見て、キーごとに最初に一致したものを採用する。
 * title は og:title を優先し、なければ `<title>` のテキストにフォールバックする。
 * og:image は相対のことがあるので、ページの URL を基準に絶対 URL に解決する。
 * title / description / siteName は、応答が大きくならないよう {@link MAX_TEXT_LENGTH} 文字までにする。og:image は閲覧者のブラウザが
 * `<img>` で読みに行くので、http(s) で内部向けでない宛先（readUrlSafety を通るもの）だけを返す。
 * `data:` や `javascript:` を `<img src>` に入れず、閲覧者のブラウザに localhost や社内ネットワークを読みに行かせない。
 *
 * HTML は外部のページなので、悪意のある入力でも処理時間が入力の長さに比例するように書く（2MB まで読む）。
 * 正規表現は、失敗したときに次の `<` や区切りまでで止まる形にする。たとえば `<meta\b[^>]*>` だと、
 * 閉じない `<meta ` が続いたとき、開始位置ごとに末尾まで調べて、時間が長さの 2 乗に増える。
 *
 * @param input.html - 取得したページの HTML
 * @param input.url - HTML を取得したページの URL（相対の og:image の基準）
 * @returns Open Graph メタデータ。取れない項目と、安全でない og:image は null
 * @example
 * ```ts
 * makeLinkPreviewMeta({
 *   html: '<title>記事</title><meta property="og:image" content="/og.png">',
 *   url: 'https://example.com/posts/1',
 * })
 * // => { title: '記事', description: null, image: 'https://example.com/og.png', siteName: null }
 * ```
 */
export function makeLinkPreviewMeta(input: z.infer<typeof MakeLinkPreviewMetaInput>) {
  const { html, url } = input
  // 開始タグは次の `<` までに閉じているものだけを見る（閉じない `<meta ` で末尾まで調べ直さない）
  const metas = Array.from(html.matchAll(/<meta\b[^<>]*>/giu), (tag) => {
    // 属性名は空白か引用符の直後からだけ読み始める（区切りのない長い文字の並びを、1 文字ずつずらして調べ直さない）
    const attributes = new Map(
      Array.from(
        tag[0].matchAll(/(?<![^\s"'])([^\s=<>"'/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gu),
        (match) =>
          [
            (match[1] ?? '').toLowerCase(),
            decodeEntities({ text: match[2] ?? match[3] ?? match[4] ?? '' }),
          ] as const,
      ),
    )
    return {
      key: (attributes.get('property') ?? attributes.get('name') ?? '').toLowerCase(),
      content: attributes.get('content'),
    } as const
  })
  const pick = (...keys: readonly string[]) => {
    const content = metas.find(
      (meta) => meta.content !== undefined && keys.includes(meta.key),
    )?.content
    return content === undefined ? null : truncateText({ text: content })
  }
  // `<title>([\s\S]*?)<\/title>` だと、閉じない <title> が続いたとき開始位置ごとに末尾まで調べる。
  const titleOpen = /<title\b[^<>]*>/iu.exec(html)
  const titleRest = titleOpen === null ? '' : html.slice(titleOpen.index + titleOpen[0].length)
  const titleEnd = titleRest.search(/<\/title\s*>/iu)
  const titleText = truncateText({
    text: decodeEntities({ text: titleEnd === -1 ? '' : titleRest.slice(0, titleEnd) }).trim(),
  })
  const rawImage = pick('og:image', 'og:image:url')
  const image = rawImage === null ? null : makeAbsoluteUrl({ raw: rawImage, base: url })
  return {
    title: pick('og:title') ?? (titleText === '' ? null : titleText),
    description: pick('og:description', 'description'),
    image: image !== null && readUrlSafety({ raw: image }) ? image : null,
    siteName: pick('og:site_name'),
  } as const
}
