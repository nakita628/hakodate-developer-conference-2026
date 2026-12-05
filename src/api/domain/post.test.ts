import { describe, expect, test } from 'vite-plus/test'

import { isPostAuthor, makePost, makePosts, parseMentions } from './post'

describe('isPostAuthor', () => {
  test('ポストの作者の ID と同じときだけ true を返す', () => {
    expect(
      isPostAuthor({ authorId: 'gi534l3re1umhd2j2baj1bx3', userId: 'gi534l3re1umhd2j2baj1bx3' }),
    ).toBe(true)
    expect(
      isPostAuthor({ authorId: 'gi534l3re1umhd2j2baj1bx3', userId: 's72htmrv66szyq22gm17f10z' }),
    ).toBe(false)
  })
})

const haruka = {
  id: 'gi534l3re1umhd2j2baj1bx3',
  username: 'sato_haruka',
  fullName: '佐藤 遥',
  profileImg: 'avatars/pzyrz2f44h8q6ygpqna3m5vr',
} as const

const kenta = {
  id: 's72htmrv66szyq22gm17f10z',
  username: 'k_takahashi7',
  fullName: '高橋 健太',
  profileImg: null,
} as const

const harukaSummary = {
  id: 'gi534l3re1umhd2j2baj1bx3',
  username: 'sato_haruka',
  fullName: '佐藤 遥',
  profileImg: '/api/media/avatars/pzyrz2f44h8q6ygpqna3m5vr',
} as const

const kentaSummary = {
  id: 's72htmrv66szyq22gm17f10z',
  username: 'k_takahashi7',
  fullName: '高橋 健太',
  profileImg: null,
} as const

const noEngagement = {
  likeCounts: [],
  likedPostIds: [],
  commentCounts: [],
  bookmarkedPostIds: [],
} as const

const zeroEngagement = { likeCount: 0, liked: false, commentCount: 0, bookmarked: false } as const

describe('makePosts', () => {
  test('本文だけのポストを、リポスト 0 件・メンションなしで組み立てる', () => {
    const createdAt = new Date('2026-07-18T08:15:30.104Z')
    const updatedAt = new Date('2026-07-18T08:20:12.870Z')
    expect(
      makePosts({
        posts: [
          {
            id: 'w1epvg2nyemo4x81kuypi1ep',
            authorId: 's72htmrv66szyq22gm17f10z',
            text: '懇親会の会場は五稜郭公園前の近くです。',
            img: null,
            repostedById: null,
            createdAt,
            updatedAt,
          },
        ],
        postParts: {
          authors: [kenta],
          repostCounts: [],
          repostedPostIds: [],
          ...noEngagement,
          mentions: [],
        },
      }),
    ).toStrictEqual([
      {
        id: 'w1epvg2nyemo4x81kuypi1ep',
        text: '懇親会の会場は五稜郭公園前の近くです。',
        author: kentaSummary,
        repostCount: 0,
        reposted: false,
        ...zeroEngagement,
        mentions: [],
        createdAt,
        updatedAt,
      },
    ])
  })

  test('画像だけのポストに text を付けず、画像を配信用の URL にする', () => {
    const createdAt = new Date('2026-07-18T03:02:19.660Z')
    expect(
      makePosts({
        posts: [
          {
            id: 'rtamr13puqsjj5f7q183mzed',
            authorId: 'gi534l3re1umhd2j2baj1bx3',
            text: null,
            img: 'posts/if3b0bgjiaexh2hbi7yb16ix',
            repostedById: null,
            createdAt,
            updatedAt: createdAt,
          },
        ],
        postParts: {
          authors: [haruka],
          repostCounts: [],
          repostedPostIds: [],
          ...noEngagement,
          mentions: [],
        },
      }),
    ).toStrictEqual([
      {
        id: 'rtamr13puqsjj5f7q183mzed',
        img: '/api/media/posts/if3b0bgjiaexh2hbi7yb16ix',
        author: harukaSummary,
        repostCount: 0,
        reposted: false,
        ...zeroEngagement,
        mentions: [],
        createdAt,
        updatedAt: createdAt,
      },
    ])
  })

  test('リポスト・いいね・コメントの件数、自分がリポスト / いいね / ブックマーク済みか、リポストした人・メンションされた人を付ける', () => {
    const createdAt = new Date('2026-07-18T09:41:07.552Z')
    expect(
      makePosts({
        posts: [
          {
            id: 'is1dtapjytf21f5vavf2g7q0',
            authorId: 'gi534l3re1umhd2j2baj1bx3',
            text: '@k_takahashi7 函館デベロッパーカンファレンスおつかれさまでした！',
            img: 'posts/if3b0bgjiaexh2hbi7yb16ix',
            repostedById: 's72htmrv66szyq22gm17f10z',
            createdAt,
            updatedAt: createdAt,
          },
        ],
        postParts: {
          authors: [haruka, kenta],
          repostCounts: [
            { postId: 'is1dtapjytf21f5vavf2g7q0', count: 12 },
            { postId: 'w1epvg2nyemo4x81kuypi1ep', count: 3 },
          ],
          repostedPostIds: [{ postId: 'is1dtapjytf21f5vavf2g7q0' }],
          likeCounts: [
            { postId: 'is1dtapjytf21f5vavf2g7q0', count: 31 },
            { postId: 'w1epvg2nyemo4x81kuypi1ep', count: 4 },
          ],
          likedPostIds: [{ postId: 'is1dtapjytf21f5vavf2g7q0' }],
          commentCounts: [{ postId: 'is1dtapjytf21f5vavf2g7q0', count: 5 }],
          bookmarkedPostIds: [{ postId: 'is1dtapjytf21f5vavf2g7q0' }],
          mentions: [
            { postId: 'is1dtapjytf21f5vavf2g7q0', ...kenta },
            { postId: 'w1epvg2nyemo4x81kuypi1ep', ...haruka },
          ],
        },
      }),
    ).toStrictEqual([
      {
        id: 'is1dtapjytf21f5vavf2g7q0',
        text: '@k_takahashi7 函館デベロッパーカンファレンスおつかれさまでした！',
        img: '/api/media/posts/if3b0bgjiaexh2hbi7yb16ix',
        author: harukaSummary,
        repostCount: 12,
        reposted: true,
        likeCount: 31,
        liked: true,
        commentCount: 5,
        bookmarked: true,
        repostedBy: kentaSummary,
        mentions: [kentaSummary],
        createdAt,
        updatedAt: createdAt,
      },
    ])
  })

  test('作者が見つからないポストを除き、リポストした人が見つからなければ repostedBy を付けない', () => {
    const createdAt = new Date('2026-07-17T22:48:51.027Z')
    const result = makePosts({
      posts: [
        {
          id: 'mjg9bl8iirl1sx7uwrexr4t7',
          authorId: 'bruh6y6cayy09zemnw8r6bev',
          text: '退会したユーザーのポスト',
          img: null,
          repostedById: null,
          createdAt,
          updatedAt: createdAt,
        },
        {
          id: 'w1epvg2nyemo4x81kuypi1ep',
          authorId: 's72htmrv66szyq22gm17f10z',
          text: '懇親会の会場は五稜郭公園前の近くです。',
          img: null,
          repostedById: 'bruh6y6cayy09zemnw8r6bev',
          createdAt,
          updatedAt: createdAt,
        },
      ],
      postParts: {
        authors: [kenta],
        repostCounts: [],
        repostedPostIds: [],
        ...noEngagement,
        mentions: [],
      },
    })
    expect(result.map((post) => post.id)).toStrictEqual(['w1epvg2nyemo4x81kuypi1ep'])
    expect(result.at(0)).not.toHaveProperty('repostedBy')
  })
})

describe('makePost', () => {
  const post = {
    id: 'is1dtapjytf21f5vavf2g7q0',
    authorId: 'gi534l3re1umhd2j2baj1bx3',
    text: 'はじめての登壇、緊張したけど楽しかった！',
    img: null,
    createdAt: new Date('2026-07-18T09:41:07.552Z'),
    updatedAt: new Date('2026-07-18T09:41:07.552Z'),
  } as const

  test('1 件のポストを、リポストした人なしで組み立てる', () => {
    expect(
      makePost({
        post,
        postParts: {
          authors: [haruka],
          repostCounts: [{ postId: 'is1dtapjytf21f5vavf2g7q0', count: 2 }],
          repostedPostIds: [],
          ...noEngagement,
          mentions: [],
        },
      }),
    ).toStrictEqual({
      id: 'is1dtapjytf21f5vavf2g7q0',
      text: 'はじめての登壇、緊張したけど楽しかった！',
      author: harukaSummary,
      repostCount: 2,
      reposted: false,
      ...zeroEngagement,
      mentions: [],
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
    })
  })

  test('作者が見つからなければ undefined を返す', () => {
    expect(
      makePost({
        post,
        postParts: {
          authors: [kenta],
          repostCounts: [],
          repostedPostIds: [],
          ...noEngagement,
          mentions: [],
        },
      }),
    ).toBeUndefined()
  })
})

describe('parseMentions', () => {
  test('@ユーザー名を小文字で重複なく取り出す（メールや URL の中・16 文字以上は除き、10 件まで）', () => {
    expect(
      parseMentions({
        text: '@sato_haruka @K_Takahashi7 今日の発表よかったです！ @SATO_HARUKA',
      }),
    ).toStrictEqual(['sato_haruka', 'k_takahashi7'])
    expect(
      parseMentions({ text: '明日の受付はお二人にお願いします@sato_haruka、@k_takahashi7.' }),
    ).toStrictEqual(['sato_haruka', 'k_takahashi7'])
    expect(
      parseMentions({
        text: 'お問い合わせは staff@hakodate-dev.jp か https://mastodon.social/@sato_haruka まで @@k_takahashi7',
      }),
    ).toStrictEqual([])
    expect(parseMentions({ text: '@hakodate_devconf @hakodate_devcon' })).toStrictEqual([
      'hakodate_devcon',
    ])
    expect(
      parseMentions({
        text: '登壇者のみなさん @sato_haruka @k_takahashi7 @suzuki_ren @mio_yamamoto @nakamura_sora @kobayashi_yui @ito_daichi @watanabe_aoi @kato_riku @yoshida_mei @yamada_kaito @sasaki_hina ありがとうございました！',
      }),
    ).toStrictEqual([
      'sato_haruka',
      'k_takahashi7',
      'suzuki_ren',
      'mio_yamamoto',
      'nakamura_sora',
      'kobayashi_yui',
      'ito_daichi',
      'watanabe_aoi',
      'kato_riku',
      'yoshida_mei',
    ])
  })

  test('メンションのない本文と空の本文で空配列を返す', () => {
    expect(parseMentions({ text: '今日の函館は快晴。五稜郭タワーがよく見える。' })).toStrictEqual(
      [],
    )
    expect(parseMentions({ text: '' })).toStrictEqual([])
  })
})
