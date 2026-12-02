import { describe, expect, test } from 'vite-plus/test'

import { readDevicesToRevoke, readRefreshDecision } from './refreshToken'

const family = {
  userId: 'u1',
  currentJti: 'jt2',
  previousJti: 'jt1',
  rotatedAt: new Date('2026-01-15T09:30:00.000Z'),
  expiresAt: new Date('2026-02-14T09:30:00.000Z'),
  absoluteExpiresAt: new Date('2026-04-15T09:30:00.000Z'),
  revokedAt: null,
} as const

describe('readRefreshDecision', () => {
  test('今の jti なら入れ替え、直前の jti は猶予の間だけ許し、それより古ければ再利用とする', () => {
    const base = { family, userId: 'u1', graceSec: 60 } as const
    expect(
      readRefreshDecision({ ...base, jti: 'jt2', now: new Date('2026-01-15T09:31:00.000Z') }),
    ).toBe('rotate')
    expect(
      readRefreshDecision({ ...base, jti: 'jt1', now: new Date('2026-01-15T09:31:00.000Z') }),
    ).toBe('grace')
    expect(
      readRefreshDecision({ ...base, jti: 'jt1', now: new Date('2026-01-15T09:31:01.000Z') }),
    ).toBe('reuse')
    expect(
      readRefreshDecision({ ...base, jti: 'jt0', now: new Date('2026-01-15T09:30:10.000Z') }),
    ).toBe('reuse')
  })

  test('別のユーザー・取り消し済み・期限切れの系列を通さない', () => {
    const now = new Date('2026-01-15T09:31:00.000Z')
    expect(readRefreshDecision({ family, userId: 'u2', jti: 'jt2', now, graceSec: 60 })).toBe(
      'invalid',
    )
    expect(
      readRefreshDecision({
        family: { ...family, revokedAt: now },
        userId: 'u1',
        jti: 'jt2',
        now,
        graceSec: 60,
      }),
    ).toBe('revoked')
    expect(
      readRefreshDecision({
        family,
        userId: 'u1',
        jti: 'jt2',
        now: new Date('2026-02-14T09:30:00.000Z'),
        graceSec: 60,
      }),
    ).toBe('expired')
    expect(
      readRefreshDecision({
        family: { ...family, expiresAt: new Date('2026-05-01T00:00:00.000Z') },
        userId: 'u1',
        jti: 'jt2',
        now: new Date('2026-04-15T09:30:00.000Z'),
        graceSec: 60,
      }),
    ).toBe('expired')
  })
})

describe('readDevicesToRevoke', () => {
  test('上限に届いていたら長く使っていない端末から選ぶ', () => {
    const devices = [
      { id: 'a', lastUsedAt: new Date('2026-01-03T00:00:00.000Z') },
      { id: 'b', lastUsedAt: new Date('2026-01-01T00:00:00.000Z') },
      { id: 'c', lastUsedAt: new Date('2026-01-02T00:00:00.000Z') },
    ]
    expect(readDevicesToRevoke({ devices, max: 5 })).toStrictEqual([])
    expect(readDevicesToRevoke({ devices, max: 3 })).toStrictEqual(['b'])
    expect(readDevicesToRevoke({ devices, max: 2 })).toStrictEqual(['b', 'c'])
  })
})
