import { describe, expect, test } from 'vite-plus/test'

import { makeAbsoluteUrl, makeHtmlText, makeLinkPreviewMeta, readUrlSafety } from './linkPreview'

describe('readUrlSafety', () => {
  test('http / https の公開されたホストを安全とする', () => {
    expect(readUrlSafety({ raw: 'https://zenn.dev/sato_haruka/articles/hono-d1-sns' })).toBe(true)
    expect(readUrlSafety({ raw: 'http://www.hakodate-ct.ac.jp/' })).toBe(true)
    expect(readUrlSafety({ raw: 'http://8.8.8.8/' })).toBe(true)
    expect(readUrlSafety({ raw: 'http://[2001:4860:4860::8888]/' })).toBe(true)
  })

  test('URL として読めないものと http / https 以外を拒否する', () => {
    expect(readUrlSafety({ raw: '函館のおすすめラーメン' })).toBe(false)
    expect(readUrlSafety({ raw: 'ftp://ftp.riken.jp/Linux/' })).toBe(false)
    expect(readUrlSafety({ raw: 'data:text/html,<script>alert(1)</script>' })).toBe(false)
  })

  test('内部向けのホスト名を拒否する', () => {
    expect(readUrlSafety({ raw: 'http://localhost:8787/api/users/me' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://app.localhost/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://localhost./' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://printer.local/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://db.internal/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://db.internal./' })).toBe(false)
  })

  test('ループバック・プライベート・リンクローカルの IP アドレスを拒否する', () => {
    expect(readUrlSafety({ raw: 'http://127.0.0.1:5432/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://10.0.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://172.16.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://192.168.1.1/admin' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://169.254.169.254/latest/meta-data/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://0.0.0.0/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[::1]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[::]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[fd00::1]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[fe80::1]/' })).toBe(false)
  })

  test('10 進・16 進・省略形や IPv6 に埋め込んだループバックも拒否する', () => {
    expect(readUrlSafety({ raw: 'http://2130706433/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://0x7f000001/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://127.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[::ffff:127.0.0.1]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[::127.0.0.1]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[64:ff9b::7f00:1]/' })).toBe(false)
  })

  test('特殊用途の IP アドレスを拒否し、その範囲のすぐ外は安全とする', () => {
    expect(readUrlSafety({ raw: 'http://100.64.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://100.127.255.255/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://100.128.0.1/' })).toBe(true)
    expect(readUrlSafety({ raw: 'http://172.32.0.1/' })).toBe(true)
    expect(readUrlSafety({ raw: 'http://198.18.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://198.19.255.255/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://224.0.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://255.255.255.255/' })).toBe(false)
  })

  test('ドメイン名を IP アドレスとして判定しない', () => {
    expect(readUrlSafety({ raw: 'https://fc2.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://fdic.gov/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://feature.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://fe80.example.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://10.example.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://127.example.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://192.168.example.com/' })).toBe(true)
  })
})

describe('makeAbsoluteUrl', () => {
  test('相対 URL を base から絶対 URL にし、base が読めなければ null を返す', () => {
    const base = 'https://zenn.dev/sato_haruka/articles/hono-d1-sns'
    expect(makeAbsoluteUrl({ raw: '/images/og/hono-d1-sns.png', base })).toBe(
      'https://zenn.dev/images/og/hono-d1-sns.png',
    )
    expect(makeAbsoluteUrl({ raw: 'hono-d1-sns.png', base })).toBe(
      'https://zenn.dev/sato_haruka/articles/hono-d1-sns.png',
    )
    expect(
      makeAbsoluteUrl({ raw: 'https://res.cloudinary.com/zenn/image/upload/og-base.png', base }),
    ).toBe('https://res.cloudinary.com/zenn/image/upload/og-base.png')
    expect(
      makeAbsoluteUrl({ raw: '/images/og/hono-d1-sns.png', base: '函館のおすすめラーメン' }),
    ).toBeNull()
  })
})

describe('makeLinkPreviewMeta', () => {
  test('HTML の <title> と <meta> からタイトル・説明・画像・サイト名を読む', () => {
    expect(
      makeLinkPreviewMeta({
        html: `<!doctype html><html lang="ja"><head>
        <meta charset="utf-8">
        <title>Hono と D1 で SNS を作る｜Zenn</title>
        <meta property="og:title" content="Hono と D1 で SNS を作る">
        <meta name="description" content='Cloudflare Workers &amp; D1 で動く SNS を作った記録です。'>
        <meta content="/images/og/hono-d1-sns.png" property="og:image" />
        <meta property="og:site_name" content="Zenn">
      </head><body></body></html>`,
        url: 'https://zenn.dev/sato_haruka/articles/hono-d1-sns',
      }),
    ).toStrictEqual({
      title: 'Hono と D1 で SNS を作る',
      description: 'Cloudflare Workers & D1 で動く SNS を作った記録です。',
      image: 'https://zenn.dev/images/og/hono-d1-sns.png',
      siteName: 'Zenn',
    })

    expect(
      makeLinkPreviewMeta({
        html: `<TITLE> Rock &#39;n&#39; Roll &#x26; Blues の名盤 10 選 </TITLE>
        <meta name="description" content="50 年代から 70 年代の名盤を紹介します。">
        <meta property="og:description" content="編集部が選ぶ、いま聴きたい 10 枚。">
        <meta property="og:image:url" content="https://cdn.ongaku-zasshi.jp/2026/07/meiban-cover.jpg">
        <meta property="og:image:url" content="https://cdn.ongaku-zasshi.jp/2026/07/meiban-thumb.jpg">`,
        url: 'https://ongaku-zasshi.jp/features/meiban-10',
      }),
    ).toStrictEqual({
      title: "Rock 'n' Roll & Blues の名盤 10 選",
      description: '50 年代から 70 年代の名盤を紹介します。',
      image: 'https://cdn.ongaku-zasshi.jp/2026/07/meiban-cover.jpg',
      siteName: null,
    })

    expect(
      makeLinkPreviewMeta({
        html: '<title>  </title><meta property="og:title"><p>このページは準備中です。</p>',
        url: 'https://hakodate-dev.jp/timetable',
      }),
    ).toStrictEqual({ title: null, description: null, image: null, siteName: null })
  })

  test('安全でない og:image を返さない', () => {
    const unsafe = [
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk',
      'ftp://ftp.riken.jp/pub/logo.png',
      'http://localhost:8787/api/media/avatars/pzyrz2f44h8q6ygpqna3m5vr',
      'http://192.168.1.1/admin/logo.png',
    ]
    for (const content of unsafe) {
      const meta = makeLinkPreviewMeta({
        html: `<meta property="og:image" content="${content}">`,
        url: 'https://hakodate-dev.jp/timetable',
      })
      expect(meta.image).toBeNull()
    }
    const safe = makeLinkPreviewMeta({
      html: '<meta property="og:image" content="https://cdn.hakodate-dev.jp/og/timetable.png">',
      url: 'https://hakodate-dev.jp/timetable',
    })
    expect(safe.image).toBe('https://cdn.hakodate-dev.jp/og/timetable.png')
  })

  test('悪意のある 2MB の HTML でも速く終わる', () => {
    const size = 2 * 1024 * 1024
    const inputs = [
      '<title>'.repeat(size / 7),
      '<meta '.repeat(size / 6),
      `<meta ${'a'.repeat(size)}>`,
      `<meta a="${'b="'.repeat(size / 3)}>`,
    ]
    for (const html of inputs) {
      const start = performance.now()
      makeLinkPreviewMeta({ html, url: 'https://hakodate-dev.jp/timetable' })
      expect(performance.now() - start).toBeLessThan(1000)
    }
  })

  test('長い title / description を 300 文字で切り、つないだ絵文字の途中では切らない', () => {
    const meta = makeLinkPreviewMeta({
      html: `<title>${'あ'.repeat(1000)}</title><meta name="description" content="${'👨‍👩‍👧'.repeat(1000)}">`,
      url: 'https://hakodate-dev.jp/timetable',
    })
    expect(meta.title).toBe('あ'.repeat(300))
    expect(meta.description).toBe('👨‍👩‍👧'.repeat(300))
  })

  test('最初の <title> を閉じタグまで読む', () => {
    const url = 'https://zenn.dev/sato_haruka/articles/hono-d1-sns'
    expect(
      makeLinkPreviewMeta({ html: '<title>TypeScript で a < b を型で表す</title>', url }).title,
    ).toBe('TypeScript で a < b を型で表す')
    expect(
      makeLinkPreviewMeta({ html: '<TITLE lang="ja">函館の朝市を歩く</Title >', url }).title,
    ).toBe('函館の朝市を歩く')
    expect(
      makeLinkPreviewMeta({
        html: '<title>Hono と D1 で SNS を作る</title><svg><title>ロゴ</title></svg>',
        url,
      }).title,
    ).toBe('Hono と D1 で SNS を作る')
    expect(makeLinkPreviewMeta({ html: '<title>読み込み中', url }).title).toBeNull()
  })
  test('引用符のない属性値と name="og:..." の書き方も読む', () => {
    expect(
      makeLinkPreviewMeta({
        html: `<meta name=og:title content=函館デベロッパーカンファレンス2026>
        <meta name="og:description" content="2026 年 7 月 18 日（土）函館市で開催">
        <META PROPERTY="OG:SITE_NAME" CONTENT="connpass">`,
        url: 'https://hakodate-dev.connpass.com/event/341205/',
      }),
    ).toStrictEqual({
      title: '函館デベロッパーカンファレンス2026',
      description: '2026 年 7 月 18 日（土）函館市で開催',
      image: null,
      siteName: 'connpass',
    })
  })

  test('content のない <meta> を飛ばして、同じキーの次の <meta> を読む', () => {
    expect(
      makeLinkPreviewMeta({
        html: `<meta property="og:description">
        <meta property="og:description" content="タイムテーブルを公開しました。">`,
        url: 'https://hakodate-dev.jp/timetable',
      }).description,
    ).toBe('タイムテーブルを公開しました。')
  })

  test('名前付き・10 進・16 進の文字参照を戻し、知らない参照と範囲外の番号はそのまま残す', () => {
    const url = 'https://zenn.dev/sato_haruka/articles/hono-d1-sns'
    expect(
      makeLinkPreviewMeta({
        html: '<title>&lt;dialog&gt; と &quot;popover&quot; の使い分け &#x1F525; It&apos;s&nbsp;new &#12354;&#X3044;</title>',
        url,
      }).title,
    ).toBe('<dialog> と "popover" の使い分け 🔥 It\'s\u00a0new あい')
    expect(
      makeLinkPreviewMeta({
        html: '<title>&copy; 2026 Hakodate Dev &#0; &#x110000; R&D</title>',
        url,
      }).title,
    ).toBe('&copy; 2026 Hakodate Dev &#0; &#x110000; R&D')
  })

  test('ページの URL が読めないとき、相対の og:image を返さない', () => {
    expect(
      makeLinkPreviewMeta({
        html: '<meta property="og:image" content="/images/og/hono-d1-sns.png">',
        url: '',
      }).image,
    ).toBeNull()
  })
})

describe('makeHtmlText', () => {
  test('ページの文字コードで読み、charset がないときや知らない名前のときは UTF-8 で読む', () => {
    const sjis = new Uint8Array([0x94, 0x9f, 0x8a, 0xd9, 0x90, 0x56, 0x95, 0xb7])
    const eucJp = new Uint8Array([0xc8, 0xa1, 0xb4, 0xdb, 0xbf, 0xb7, 0xca, 0xb9])
    const utf8 = new TextEncoder().encode('函館新聞')
    expect(makeHtmlText({ body: sjis, contentType: 'text/html; charset=Shift_JIS' })).toBe(
      '函館新聞',
    )
    expect(makeHtmlText({ body: eucJp, contentType: 'text/html;charset="EUC-JP"' })).toBe(
      '函館新聞',
    )
    expect(makeHtmlText({ body: utf8, contentType: 'text/html; charset=UTF-8' })).toBe('函館新聞')
    expect(makeHtmlText({ body: utf8, contentType: 'text/html' })).toBe('函館新聞')
    expect(makeHtmlText({ body: utf8, contentType: 'text/html; charset=x-unknown' })).toBe(
      '函館新聞',
    )
  })

  test('ヘッダーに charset がないときは <meta> の charset で読む', () => {
    const title = [0x94, 0x9f, 0x8a, 0xd9, 0x90, 0x56, 0x95, 0xb7]
    const encoder = new TextEncoder()
    for (const meta of [
      '<meta charset="Shift_JIS">',
      '<meta http-equiv="Content-Type" content="text/html; charset=Shift_JIS">',
    ]) {
      const body = new Uint8Array([
        ...encoder.encode(`<html><head>${meta}<title>`),
        ...title,
        ...encoder.encode('</title></head></html>'),
      ])
      const html = makeHtmlText({ body, contentType: 'text/html' })
      expect(
        makeLinkPreviewMeta({ html, url: 'https://www.hakodate-shimbun.example/' }).title,
      ).toBe('函館新聞')
    }
  })
})
