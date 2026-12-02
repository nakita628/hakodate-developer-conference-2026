import { describe, expect, test } from 'vite-plus/test'

import { makeAbsoluteUrl, makeHtmlText, makeLinkPreviewMeta, readUrlSafety } from './linkPreview'

/**
 * domain/linkPreview の単体テスト。ネットワークに触れない純粋関数なので、URL の文字列を渡して確かめる。
 */

describe('readUrlSafety', () => {
  test('http / https の公開されたホストだけを安全とする', () => {
    expect(readUrlSafety({ raw: 'https://example.com/article' })).toBe(true)
    expect(readUrlSafety({ raw: 'http://example.com/' })).toBe(true)

    expect(readUrlSafety({ raw: 'not a url' })).toBe(false)
    expect(readUrlSafety({ raw: 'ftp://example.com/' })).toBe(false)
    expect(readUrlSafety({ raw: 'data:text/html,hello' })).toBe(false)

    expect(readUrlSafety({ raw: 'http://localhost:8787/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://printer.local/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://db.internal/' })).toBe(false)

    expect(readUrlSafety({ raw: 'http://127.0.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://10.0.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://172.16.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://192.168.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://169.254.169.254/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://0.0.0.0/' })).toBe(false)
    // 172.32.x はプライベートの範囲外
    expect(readUrlSafety({ raw: 'http://172.32.0.1/' })).toBe(true)

    // 10 進表記も URL パーサが 127.0.0.1 に正規化するので拒否される
    expect(readUrlSafety({ raw: 'http://2130706433/' })).toBe(false)

    expect(readUrlSafety({ raw: 'http://[::1]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[::]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[::ffff:127.0.0.1]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[fd00::1]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[fe80::1]/' })).toBe(false)
  })

  test('ドメイン名を IP アドレスとして判定しない', () => {
    expect(readUrlSafety({ raw: 'https://fc2.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://fdic.gov/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://feature.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://fe80.example.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://10.example.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://127.example.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'https://192.168.example.com/' })).toBe(true)
    expect(readUrlSafety({ raw: 'http://8.8.8.8/' })).toBe(true)
    expect(readUrlSafety({ raw: 'http://[2001:4860:4860::8888]/' })).toBe(true)
  })

  test('特殊用途の IP アドレスも拒否する', () => {
    // 16 進や省略形の IPv4 も、URL パーサが 127.0.0.1 に正規化するので拒否される
    expect(readUrlSafety({ raw: 'http://0x7f000001/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://127.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://100.64.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://100.127.255.255/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://100.128.0.1/' })).toBe(true)
    expect(readUrlSafety({ raw: 'http://198.18.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://198.19.255.255/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://224.0.0.1/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://255.255.255.255/' })).toBe(false)
    // IPv4 互換 IPv6（[::127.0.0.1] は [::7f00:1] に正規化される）
    expect(readUrlSafety({ raw: 'http://[::127.0.0.1]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://[64:ff9b::7f00:1]/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://app.localhost/' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://localhost./' })).toBe(false)
    expect(readUrlSafety({ raw: 'http://db.internal./' })).toBe(false)
  })
})

describe('makeAbsoluteUrl', () => {
  test('相対 URL を base から絶対 URL にし、base が読めなければ null を返す', () => {
    expect(makeAbsoluteUrl({ raw: '/og.png', base: 'https://example.com/posts/1' })).toBe(
      'https://example.com/og.png',
    )
    expect(makeAbsoluteUrl({ raw: 'og.png', base: 'https://example.com/posts/1' })).toBe(
      'https://example.com/posts/og.png',
    )
    expect(
      makeAbsoluteUrl({ raw: 'https://cdn.example.com/a.png', base: 'https://example.com/' }),
    ).toBe('https://cdn.example.com/a.png')
    expect(makeAbsoluteUrl({ raw: '/og.png', base: 'not a url' })).toBeNull()
  })
})

describe('makeLinkPreviewMeta', () => {
  test('HTML の <title> と <meta> からタイトル・説明・画像・サイト名を読む', () => {
    expect(
      makeLinkPreviewMeta({
        html: `<html><head>
        <title>ページのタイトル</title>
        <meta property="og:title" content="OG のタイトル">
        <meta name="description" content='説明 &amp; 補足'>
        <meta content="/og.png" property="og:image" />
        <meta property="og:site_name" content="Example">
      </head></html>`,
        url: 'https://example.com/posts/1',
      }),
    ).toStrictEqual({
      title: 'OG のタイトル',
      description: '説明 & 補足',
      image: 'https://example.com/og.png',
      siteName: 'Example',
    })

    expect(
      makeLinkPreviewMeta({
        html: `<TITLE> Tom &#39;s &#x26; Jerry </TITLE>
        <meta name="description" content="普通の説明">
        <meta property="og:description" content="OG の説明">
        <meta property="og:image:url" content="https://cdn.example.com/a.png">
        <meta property="og:image:url" content="https://cdn.example.com/b.png">`,
        url: 'https://example.com/',
      }),
    ).toStrictEqual({
      title: "Tom 's & Jerry",
      description: '普通の説明',
      image: 'https://cdn.example.com/a.png',
      siteName: null,
    })

    expect(
      makeLinkPreviewMeta({
        html: '<title>  </title><meta property="og:title"><p>本文</p>',
        url: 'https://example.com/',
      }),
    ).toStrictEqual({ title: null, description: null, image: null, siteName: null })
  })

  test('安全でない og:image を返さない', () => {
    const unsafe = [
      'data:image/png;base64,AAAA',
      'ftp://example.com/a.png',
      'http://localhost:8787/a.png',
      'http://192.168.0.1/a.png',
    ]
    for (const content of unsafe) {
      const meta = makeLinkPreviewMeta({
        html: `<meta property="og:image" content="${content}">`,
        url: 'https://example.com/',
      })
      expect(meta.image).toBeNull()
    }
    const safe = makeLinkPreviewMeta({
      html: '<meta property="og:image" content="https://cdn.example.com/a.png">',
      url: 'https://example.com/',
    })
    expect(safe.image).toBe('https://cdn.example.com/a.png')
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
      makeLinkPreviewMeta({ html, url: 'https://example.com/' })
      // 遅い環境でも落ちないよう、上限に余裕を持たせる
      expect(performance.now() - start).toBeLessThan(1000)
    }
  })

  test('長い title / description を 300 文字で切る', () => {
    const meta = makeLinkPreviewMeta({
      html: `<title>${'あ'.repeat(1000)}</title><meta name="description" content="${'👨‍👩‍👧'.repeat(1000)}">`,
      url: 'https://example.com/',
    })
    expect(meta.title).toBe('あ'.repeat(300))
    // 家族の絵文字（複数のコードポイントをつないだ 1 文字）の途中では切らない
    expect(meta.description).toBe('👨‍👩‍👧'.repeat(300))
  })

  test('最初の <title> を閉じタグまで読む', () => {
    expect(
      makeLinkPreviewMeta({ html: '<title>a < b</title>', url: 'https://example.com/' }).title,
    ).toBe('a < b')
    expect(
      makeLinkPreviewMeta({ html: '<TITLE lang="ja">記事</Title >', url: 'https://example.com/' })
        .title,
    ).toBe('記事')
    expect(
      makeLinkPreviewMeta({
        html: '<title>1 つ目</title><title>2 つ目</title>',
        url: 'https://example.com/',
      }).title,
    ).toBe('1 つ目')
    expect(
      makeLinkPreviewMeta({ html: '<title>閉じていない', url: 'https://example.com/' }).title,
    ).toBeNull()
  })
})

describe('makeHtmlText', () => {
  // 日本語のサイトには Shift_JIS や EUC-JP のページがある。常に UTF-8 として読むと、タイトルが文字化けする。
  test('ページの文字コードで読む', () => {
    // 「あ日本」
    const sjis = new Uint8Array([0x82, 0xa0, 0x93, 0xfa, 0x96, 0x7b])
    const eucJp = new Uint8Array([0xa4, 0xa2, 0xc6, 0xfc, 0xcb, 0xdc])
    const utf8 = new TextEncoder().encode('あ日本')
    expect(makeHtmlText({ body: sjis, contentType: 'text/html; charset=Shift_JIS' })).toBe('あ日本')
    expect(makeHtmlText({ body: eucJp, contentType: 'text/html;charset="EUC-JP"' })).toBe('あ日本')
    expect(makeHtmlText({ body: utf8, contentType: 'text/html; charset=UTF-8' })).toBe('あ日本')
    // charset がなければ UTF-8
    expect(makeHtmlText({ body: utf8, contentType: 'text/html' })).toBe('あ日本')
    // 知らない名前は UTF-8 で読む（例外を投げない）
    expect(makeHtmlText({ body: utf8, contentType: 'text/html; charset=x-unknown' })).toBe('あ日本')
  })

  // ヘッダーに charset がないときは、本文の先頭にある <meta> の charset を使う。
  test('<meta> の charset も見る', () => {
    const title = [0x82, 0xa0, 0x93, 0xfa, 0x96, 0x7b]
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
      expect(makeLinkPreviewMeta({ html, url: 'https://example.com/' }).title).toBe('あ日本')
    }
  })
})
