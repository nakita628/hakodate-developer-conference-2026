import { describe, expect, test } from 'vite-plus/test'

import { readDevicesToRevoke, readRefreshDecision } from './refreshToken'

const family = {
  userId: 'gi534l3re1umhd2j2baj1bx3',
  currentJti: 'yjzsibf6tiqgxavh69cgfhpu',
  previousJti: 'lhf2wib2d5az59rgwqz5wu1x',
  rotatedAt: new Date('2026-07-18T04:12:45.000Z'),
  expiresAt: new Date('2026-08-17T04:12:45.000Z'),
  absoluteExpiresAt: new Date('2026-10-01T22:30:10.000Z'),
  revokedAt: null,
} as const

describe('readRefreshDecision', () => {
  test('今の jti なら入れ替え、直前の jti は猶予の間だけ許し、それより古ければ再利用とする', () => {
    const base = { family, userId: 'gi534l3re1umhd2j2baj1bx3', graceSec: 60 } as const
    expect(
      readRefreshDecision({
        ...base,
        jti: 'yjzsibf6tiqgxavh69cgfhpu',
        now: new Date('2026-07-18T04:27:45.000Z'),
      }),
    ).toBe('rotate')
    expect(
      readRefreshDecision({
        ...base,
        jti: 'lhf2wib2d5az59rgwqz5wu1x',
        now: new Date('2026-07-18T04:13:45.000Z'),
      }),
    ).toBe('grace')
    expect(
      readRefreshDecision({
        ...base,
        jti: 'lhf2wib2d5az59rgwqz5wu1x',
        now: new Date('2026-07-18T04:13:46.000Z'),
      }),
    ).toBe('reuse')
    expect(
      readRefreshDecision({
        ...base,
        jti: 'oohji3j50s1sbek0io988x7t',
        now: new Date('2026-07-18T04:12:55.000Z'),
      }),
    ).toBe('reuse')
  })

  test('別のユーザー・取り消し済み・期限切れの系列を通さない', () => {
    const now = new Date('2026-07-18T04:27:45.000Z')
    expect(
      readRefreshDecision({
        family,
        userId: 's72htmrv66szyq22gm17f10z',
        jti: 'yjzsibf6tiqgxavh69cgfhpu',
        now,
        graceSec: 60,
      }),
    ).toBe('invalid')
    expect(
      readRefreshDecision({
        family: { ...family, revokedAt: new Date('2026-07-18T04:20:03.000Z') },
        userId: 'gi534l3re1umhd2j2baj1bx3',
        jti: 'yjzsibf6tiqgxavh69cgfhpu',
        now,
        graceSec: 60,
      }),
    ).toBe('revoked')
    expect(
      readRefreshDecision({
        family,
        userId: 'gi534l3re1umhd2j2baj1bx3',
        jti: 'yjzsibf6tiqgxavh69cgfhpu',
        now: new Date('2026-08-17T04:12:45.000Z'),
        graceSec: 60,
      }),
    ).toBe('expired')
    expect(
      readRefreshDecision({
        family: { ...family, expiresAt: new Date('2026-10-28T09:05:31.000Z') },
        userId: 'gi534l3re1umhd2j2baj1bx3',
        jti: 'yjzsibf6tiqgxavh69cgfhpu',
        now: new Date('2026-10-01T22:30:10.000Z'),
        graceSec: 60,
      }),
    ).toBe('expired')
  })
  test('ログインしてから一度も入れ替えていない系列では、今の jti だけを通す', () => {
    const fresh = { ...family, previousJti: null, rotatedAt: null } as const
    const base = {
      userId: 'gi534l3re1umhd2j2baj1bx3',
      now: new Date('2026-07-18T04:13:00.000Z'),
      graceSec: 60,
    } as const
    expect(readRefreshDecision({ ...base, family: fresh, jti: 'yjzsibf6tiqgxavh69cgfhpu' })).toBe(
      'rotate',
    )
    expect(readRefreshDecision({ ...base, family: fresh, jti: 'lhf2wib2d5az59rgwqz5wu1x' })).toBe(
      'reuse',
    )
    expect(
      readRefreshDecision({
        ...base,
        family: { ...family, rotatedAt: null },
        jti: 'lhf2wib2d5az59rgwqz5wu1x',
      }),
    ).toBe('reuse')
  })
})

describe('readDevicesToRevoke', () => {
  test('上限に届いていたら長く使っていない端末から選ぶ', () => {
    const devices = [
      { id: 'znqzcvp10g8ht4axtreucipm', lastUsedAt: new Date('2026-07-18T04:12:45.000Z') },
      { id: 'dn332jv9vx0hobux2j1ukf90', lastUsedAt: new Date('2026-05-02T13:40:21.000Z') },
      { id: 'qk66c2rkcuj1m8ao833wgwpd', lastUsedAt: new Date('2026-07-11T23:05:58.000Z') },
    ]
    expect(readDevicesToRevoke({ devices, max: 5 })).toStrictEqual([])
    expect(readDevicesToRevoke({ devices, max: 3 })).toStrictEqual(['dn332jv9vx0hobux2j1ukf90'])
    expect(readDevicesToRevoke({ devices, max: 2 })).toStrictEqual([
      'dn332jv9vx0hobux2j1ukf90',
      'qk66c2rkcuj1m8ao833wgwpd',
    ])
  })
  test('端末が 1 台もなければ何も取り消さない', () => {
    expect(readDevicesToRevoke({ devices: [], max: 5 })).toStrictEqual([])
  })
})
