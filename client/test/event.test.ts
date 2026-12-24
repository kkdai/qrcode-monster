import { describe, expect, it } from 'vitest'
import { eventUrl, parseEventHash, parseEventScan } from '../src/event.ts'

const TOKEN = 'A'.repeat(99)
const ORIGIN = 'https://qrm.example'

describe('event QR parsing', () => {
  it('takes this site’s links, calls damaged ones broken, and leaves other domains to the monsters', () => {
    expect(parseEventScan(eventUrl(TOKEN, ORIGIN), ORIGIN)).toEqual({ kind: 'valid', token: TOKEN })
    expect(parseEventScan(eventUrl('A'.repeat(104), ORIGIN), ORIGIN)).toEqual({ kind: 'valid', token: 'A'.repeat(104) })
    for (const damaged of [`${ORIGIN}/#event=`, `${ORIGIN}/#event=${TOKEN}A`, `${ORIGIN}/#event=${TOKEN.slice(1)}!`, `${ORIGIN}/x/#event=${TOKEN}`]) {
      expect(parseEventScan(damaged, ORIGIN)).toEqual({ kind: 'broken' })
    }
    expect(parseEventScan(eventUrl(TOKEN, 'https://other.example'), ORIGIN)).toEqual({ kind: 'none' })
    expect(parseEventScan(`${ORIGIN}/#card=abc`, ORIGIN)).toEqual({ kind: 'none' })
    expect(parseEventScan('WIFI:S:Home;P:secret;;', ORIGIN)).toEqual({ kind: 'none' })
    expect(parseEventHash('#backup=abc')).toBeNull()
  })

  it('treats every listed address of the service as its own', () => {
    const listed = [ORIGIN, 'https://qrm-second.example']
    expect(parseEventScan(eventUrl(TOKEN, listed[1]!), listed)).toEqual({ kind: 'valid', token: TOKEN })
    expect(parseEventScan(eventUrl(TOKEN, 'https://other.example'), listed)).toEqual({ kind: 'none' })
  })
})
