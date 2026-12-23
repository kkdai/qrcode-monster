import { readFile, readdir } from 'node:fs/promises'
import jsqr from 'jsqr'
import { PNG } from 'pngjs'
import { describe, expect, it } from 'vitest'
import { monsterName, speciesOf } from '../../shared/src/index.ts'
import { genomeOf } from '../../client/src/about/genome.ts'
import { SAMPLES, sampleText } from '../../client/src/about/samples.ts'
import { BOBA, PEPPINCH, RADIOPUP, YAMOLE, showcaseGenome } from '../../client/src/about/showcase.ts'

// jsqr ships CommonJS types, which NodeNext reads as a namespace; at run time the default import is the function.
const jsQR = jsqr as unknown as typeof jsqr.default
const directory = new URL('../../client/public/about/qr/', import.meta.url)

/** What the page promises for each committed image. */
const EXPECTED = {
  forest: ['溫泉蜥', 'fire', 'common'],
  rainbow: ['獺小弟', 'water', 'common'],
  aurora: ['靜電球', 'electric', 'common'],
  nightmarket: ['花苞蝶', 'wood', 'common'],
  museum: ['煤角羔', 'fire', 'rare'],
  star: ['仙人球', 'wood', 'rare'],
  library: ['泡泡魚', 'water', 'epic'],
  bubbletea: ['插頭貓', 'electric', 'legendary'],
  'hotpot-57': ['椒殼蟹', 'fire', 'epic'],
  'boba-129': ['珍奶杯', 'water', 'epic'],
  'wifi-208': ['電波犬', 'electric', 'rare'],
  'yam-6': ['番薯鼠', 'wood', 'rare'],
}

describe('about page sample QR codes', () => {
  it('has one image per listed sample and no strays', async () => {
    expect((await readdir(directory)).sort()).toEqual(SAMPLES.map(({ slug }) => `${slug}.png`).sort())
    expect(SAMPLES.map(({ slug }) => slug)).toEqual(Object.keys(EXPECTED))
  })

  it.each(SAMPLES)('$slug.png scans to its text and meets the advertised monster', async ({ slug }) => {
    const image = PNG.sync.read(await readFile(new URL(`${slug}.png`, directory)))
    expect(image.width).toBeGreaterThanOrEqual(600)
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data
    expect(decoded).toBe(`https://qrcode-monster-7kgjeae4ka-de.a.run.app/?m=${slug}`)
    expect(decoded).toBe(sampleText(slug))

    const genome = await genomeOf(decoded!)
    const { element, rarity } = speciesOf(genome)
    expect([monsterName(genome, 1, 'zh-TW'), element, rarity]).toEqual(EXPECTED[slug])
  })
})

describe('about page showcase monsters', () => {
  it.each([[PEPPINCH, '椒殼蟹'], [BOBA, '珍奶杯'], [RADIOPUP, '電波犬'], [YAMOLE, '番薯鼠']])('$element family $family is a common %s', ({ element, family }, name) => {
    const genome = showcaseGenome(element, family)
    expect([monsterName(genome, 1, 'zh-TW'), speciesOf(genome).rarity]).toEqual([name, 'common'])
  })
})
