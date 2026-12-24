import { describe, expect, it } from 'vitest'
import {
  STARTERS,
  cardFallbackCode,
  emptyCardSave,
  formatCardName,
  isCardId,
  isPublicNameAllowed,
  publicCardState,
  upgradeSave,
} from '../src/index.ts'

describe('trainer card ids and name filter', () => {
  it('validates 144-bit base64url cardIds strictly', () => {
    expect(isCardId('AbCdEfGhIjKlMnOpQrStUvWx')).toBe(true)
    expect(isCardId('0123456789-_abcdefghijkl')).toBe(true)
    expect(isCardId('short')).toBe(false)
    expect(isCardId('a'.repeat(32))).toBe(false)
    expect(isCardId('../../../etc/passwd12345')).toBe(false)
    expect(isCardId(null)).toBe(false)
  })

  it('filters offensive terms across zh-TW, en, ja and URLs while allowing normal names', () => {
    expect(isPublicNameAllowed('小嵐')).toBe(true)
    expect(isPublicNameAllowed('Robin')).toBe(true)
    expect(isPublicNameAllowed('サトシ風')).toBe(true)

    expect(isPublicNameAllowed('f.u.c.k')).toBe(false)
    expect(isPublicNameAllowed('Sh1tHead')).toBe(false)
    expect(isPublicNameAllowed('幹你娘')).toBe(false)
    expect(isPublicNameAllowed('靠北王')).toBe(false)
    expect(isPublicNameAllowed('しねよ')).toBe(false)
    expect(isPublicNameAllowed('クソ野郎')).toBe(false)
    expect(isPublicNameAllowed('spam.com')).toBe(false)

    const code = cardFallbackCode('AbCdEfGhIjKlMnOpQrStUvWx')
    expect(code).toMatch(/^[A-Z0-9]{4}$/)
    expect(formatCardName(null, code, 'zh-TW')).toBe(`訓練家 ${code}`)
    expect(formatCardName(null, code, 'en')).toBe(`Trainer ${code}`)
    expect(formatCardName(null, code, 'ja')).toBe(`トレーナー ${code}`)
    expect(formatCardName('小嵐', code, 'zh-TW')).toBe('小嵐')
  })

  it('upgrades legacy saves missing card fields and strips internal maps in publicCardState', () => {
    const legacy = {
      id: 'a'.repeat(32),
      tokenHash: 'h',
      name: 'Mei',
      coins: 200,
      items: { potion: 3, capsule: 5 },
      party: ['m1'],
      monsters: { m1: { id: 'm1', genome: STARTERS.fire, level: 5, exp: 0, hp: 20, caughtAt: 1 } },
      scans: {},
      daily: { day: '2026-01-01', scans: 0, pvp: 0 },
      trainersBeaten: [],
      pvp: { wins: 0, losses: 0 },
      createdAt: 1,
    }
    const upgraded = upgradeSave(legacy)
    expect(upgraded.card).toEqual(emptyCardSave())
    expect(upgradeSave(upgraded)).toEqual(upgraded)

    const corrupt = {
      ...structuredClone(legacy),
      card: {
        id: 'not-a-valid-card',
        paused: 'yes',
        blocked: ['b'.repeat(32), 'b'.repeat(32), 'invalid-id', 123],
        defense: { day: '2026-05-01', challenges: -2, holds: 3.9, coins: 'bad', byAttacker: { ['c'.repeat(32)]: 2, bad: 5 } },
        attack: { day: '2026-05-01', rewards: 2.7, byDefender: { ['d'.repeat(32)]: -1 } },
      },
    }
    const fixed = upgradeSave(corrupt)
    expect(fixed.card.id).toBeNull()
    expect(fixed.card.paused).toBe(false)
    expect(fixed.card.blocked).toEqual(['b'.repeat(32)])
    expect(fixed.card.defense).toEqual({
      day: '2026-05-01',
      challenges: 0,
      holds: 3,
      coins: 0,
      byAttacker: { ['c'.repeat(32)]: 2 },
      unseenChallenges: 0,
      unseenHolds: 0,
      unseenCoins: 0,
    })
    expect(fixed.card.attack).toEqual({ day: '2026-05-01', rewards: 2, byDefender: {} })

    const pub = publicCardState(fixed.card)
    expect(pub.blockedCount).toBe(1)
    expect(pub).not.toHaveProperty('blocked')
    expect(pub.defense).not.toHaveProperty('byAttacker')
    expect(pub.attack).not.toHaveProperty('byDefender')
  })
})
