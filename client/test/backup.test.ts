import { describe, expect, it } from 'vitest'
import { parseBackupHash, parseBackupInput } from '../src/backup.ts'

const VALID_ID = '0123456789abcdef0123456789abcdef'
const VALID_SECRET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijk01234_'
const VALID_CARD = `${VALID_ID}.${VALID_SECRET}`

describe('backup QR parsing', () => {
  it('recognizes valid backup URLs regardless of origin, and bare backup cards', () => {
    expect(parseBackupInput(`https://example.com/#backup=${VALID_CARD}`)).toEqual({ kind: 'valid', card: VALID_CARD })
    expect(parseBackupInput(`http://localhost:8080/#backup=${VALID_CARD}`)).toEqual({ kind: 'valid', card: VALID_CARD })
    expect(parseBackupInput(`#backup=${VALID_CARD}`)).toEqual({ kind: 'valid', card: VALID_CARD })
    expect(parseBackupInput(VALID_CARD)).toEqual({ kind: 'valid', card: VALID_CARD })
  })

  it('flags broken #backup= payloads so they are never hashed into wild monsters', () => {
    expect(parseBackupInput('https://example.com/#backup=broken')).toEqual({ kind: 'broken' })
    expect(parseBackupInput('https://example.com/#backup=')).toEqual({ kind: 'broken' })
    expect(parseBackupInput('#backup=bad')).toEqual({ kind: 'broken' })
  })

  it('leaves ordinary QR payloads alone, including 32-hex filenames', () => {
    expect(parseBackupInput('d41d8cd98f00b204e9800998ecf8427e.jpg')).toEqual({ kind: 'none' })
    expect(parseBackupInput(`${VALID_ID}.too-short`)).toEqual({ kind: 'none' })
    expect(parseBackupInput('#backup')).toEqual({ kind: 'none' })
    expect(parseBackupInput('https://example.com/qr-code-monster/1')).toEqual({ kind: 'none' })
    expect(parseBackupInput('WIFI:S:Cafe;T:WPA;P:secret;;')).toEqual({ kind: 'none' })
    expect(parseBackupInput('hello world')).toEqual({ kind: 'none' })
  })

  it('parses location hashes accurately', () => {
    expect(parseBackupHash(`#backup=${VALID_CARD}`)).toEqual({ kind: 'valid', card: VALID_CARD })
    expect(parseBackupHash('#backup=bad')).toEqual({ kind: 'broken' })
    expect(parseBackupHash('#other=1')).toBeNull()
    expect(parseBackupHash('')).toBeNull()
  })
})

describe('backup links with listed addresses', () => {
  const listed = ['https://example.com', 'https://second.example']
  it('accepts a listed address and turns down any other', () => {
    expect(parseBackupInput(`https://second.example/#backup=${VALID_CARD}`, listed)).toEqual({ kind: 'valid', card: VALID_CARD })
    expect(parseBackupInput(`https://other.example/#backup=${VALID_CARD}`, listed)).toEqual({ kind: 'broken' })
    expect(parseBackupInput(`#backup=${VALID_CARD}`, listed)).toEqual({ kind: 'valid', card: VALID_CARD })
  })
})
