import { describe, expect, it } from 'vitest'
import { GENOME_PREFIX, familyKeyOf, speciesOf } from '@qrm/shared'
import { cardUrl, parseCardHash, parseCardScan } from '../src/card.ts'

const VALID_ID = 'AbCdEfGhIjKlMnOpQrStUvWx'
const ORIGIN = 'https://qrm.example'

describe('trainer card QR parsing', () => {
  it('parses same-origin #card links and rejects malformed ones without hashing as monsters', () => {
    expect(parseCardHash(`#card=${VALID_ID}`)).toEqual({ kind: 'valid', cardId: VALID_ID })
    expect(parseCardHash('#card=broken')).toEqual({ kind: 'broken' })
    expect(parseCardHash('#card=')).toEqual({ kind: 'broken' })
    expect(parseCardHash('#backup=abc')).toBeNull()
    expect(parseCardHash('')).toBeNull()

    expect(parseCardScan(cardUrl(VALID_ID, ORIGIN), ORIGIN)).toEqual({ kind: 'valid', cardId: VALID_ID })
    expect(parseCardScan(`${ORIGIN}/index.html#card=${VALID_ID}`, ORIGIN)).toEqual({ kind: 'valid', cardId: VALID_ID })
    expect(parseCardScan(`${ORIGIN}/#card=invalid-id`, ORIGIN)).toEqual({ kind: 'broken' })
  })

  it('treats other-domain #card URLs and all normal QR codes as regular wild monsters without changing results', async () => {
    expect(parseCardScan(`https://other.example/#card=${VALID_ID}`, ORIGIN)).toEqual({ kind: 'none' })
    expect(parseCardScan(`http://qrm.example/#card=${VALID_ID}`, ORIGIN)).toEqual({ kind: 'none' })
    expect(parseCardScan(`${ORIGIN}/subpath/#card=${VALID_ID}`, ORIGIN)).toEqual({ kind: 'none' })
    expect(parseCardScan('https://example.com/qr-code-monster/1', ORIGIN)).toEqual({ kind: 'none' })
    expect(parseCardScan('WIFI:S:Home;P:secret;;', ORIGIN)).toEqual({ kind: 'none' })

    // Locked check: published sample QRs still hash to their exact original genomes/species.
    const hash = async (text: string) =>
      Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(GENOME_PREFIX + text))).toString('hex')
    const sample1 = await hash('https://example.com/qr-code-monster/1')
    expect(familyKeyOf(sample1)).toBe('wood-2')
    expect(speciesOf(sample1).rarity).toBe('epic')
  })
})
