/** Share image flow: post-capture share & skip, party detail share across all 4 rarities and 3 languages, multi-evolution picker, and DOM cleanup. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { expToNext, speciesOf, statsOf, withFamily, type Element, type Genome, type Rarity } from '../../shared/src/index.ts'
import { newPlayer, save, scanText } from '../actions.ts'
import { SCREENSHOTS, type Game } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

function genomeWithRarity(element: Element, family: number, rarity: Rarity): Genome {
  const byte1 = rarity === 'common' ? 0x10 : rarity === 'rare' ? 0xb0 : rarity === 'epic' ? 0xf0 : 0xff
  const base = `00${byte1.toString(16).padStart(2, '0')}0012141618000102030405060708090a0b0c0d0e0f101112131415161718`
  const genome = withFamily(base, element, family)
  assert.equal(speciesOf(genome).rarity, rarity)
  return genome
}

/** Downscales a 1080x1350 PNG to 390px wide (mobile feed size) using area-averaged box sampling. */
function downscaleToWidth(src: PNG, targetWidth: number): PNG {
  const targetHeight = Math.round((src.height * targetWidth) / src.width)
  const out = new PNG({ width: targetWidth, height: targetHeight })
  const scaleX = src.width / targetWidth
  const scaleY = src.height / targetHeight
  for (let y = 0; y < targetHeight; y++) {
    const y0 = Math.floor(y * scaleY)
    const y1 = Math.min(src.height, Math.max(y0 + 1, Math.ceil((y + 1) * scaleY)))
    for (let x = 0; x < targetWidth; x++) {
      const x0 = Math.floor(x * scaleX)
      const x1 = Math.min(src.width, Math.max(x0 + 1, Math.ceil((x + 1) * scaleX)))
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let count = 0
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * src.width + sx) * 4
          r += src.data[i]!
          g += src.data[i + 1]!
          b += src.data[i + 2]!
          a += src.data[i + 3]!
          count += 1
        }
      }
      const o = (y * targetWidth + x) * 4
      out.data[o] = Math.round(r / count)
      out.data[o + 1] = Math.round(g / count)
      out.data[o + 2] = Math.round(b / count)
      out.data[o + 3] = Math.round(a / count)
    }
  }
  return out
}

async function verifySharePng(path: string, expectedUrl: string, forbidden: string[] = [], thumbPath?: string) {
  const png = PNG.sync.read(await readFile(path))
  assert.equal(png.width, 1080, `${path} width`)
  assert.equal(png.height, 1350, `${path} height`)
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
  assert.ok(decoded?.data, `decoded homepage QR from ${path}`)
  assert.equal(decoded.data, expectedUrl, 'QR points strictly to game homepage')
  for (const secret of forbidden) assert.ok(!decoded.data.includes(secret), 'QR contains no secret/genome')

  // Also verify the QR remains readable at mobile-feed scale (390px wide).
  const thumb = downscaleToWidth(png, 390)
  if (thumbPath) await writeFile(thumbPath, PNG.sync.write(thumb))
  const decodedThumb = jsQR(new Uint8ClampedArray(thumb.data), thumb.width, thumb.height)
  assert.ok(decodedThumb?.data, `decoded homepage QR from 390px thumbnail of ${path}`)
  assert.equal(decodedThumb.data, expectedUrl, '390px thumbnail QR points strictly to game homepage')
}

/** Throws capsules every turn until the monster is caught and stops at the post-capture share prompt. */
async function captureUntilSharePrompt(game: Game, payload: string) {
  await scanText(game, payload)
  let turns = 0
  while ((await game.scene()).includes('battle')) {
    const ids = await game.ids()
    if (ids.includes('share') && ids.includes('skip')) return true
    const member = ids.find((id) => id.startsWith('member-'))
    if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
    else if (ids.includes('capsule')) await game.tap('capsule').catch(() => {})
    else if (member) await game.tap(member).catch(() => {})
    else if (ids.includes('fight')) {
      turns += 1
      await game.tap('bag').catch(() => {})
    } else await game.page.waitForTimeout(120)
    assert.ok(turns < 60, 'capture battle ends')
  }
  return false
}

await scenario(async ({ url, dataDir, step, open }) => {
  const homeUrl = `${url}/`
  const { game, page, errors } = await open(VIEWS.mobile)
  await newPlayer(game, '小嵐', 'fire')
  await game.waitScene('town')

  // Prepare the test save: 60 capsules and 3 full-HP monsters so captures never run dry.
  const initial = await save(game)
  const file = join(dataDir, `${initial.id}.json`)
  const prep = JSON.parse(await readFile(file, 'utf8'))
  prep.items.capsule = 60
  for (const [id, element, family] of [['p-2', 'water', 0], ['p-3', 'wood', 0]] as const) {
    const g = genomeWithRarity(element, family, 'common')
    prep.monsters[id] = { id, genome: g, level: 5, exp: 0, hp: statsOf(g, 5).hp, caughtAt: Date.now() }
    prep.party.push(id)
  }
  await writeFile(file, JSON.stringify(prep))
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.advance('scan')

  // 1. Capture a wild monster, open the share card right after capture, download & verify PNG.
  const prompted = await captureUntilSharePrompt(game, 'share-secret-qr-1')
  assert.ok(prompted, 'share choice appeared after capture')
  await game.shot('share-01-caught-prompt')

  await game.tap('share')
  await game.waitFor('share-save')
  await page.locator('img.saved-image').waitFor({ state: 'visible' })
  await page.waitForTimeout(250)
  await game.shot('share-02-caught-modal')

  const [caughtDownload] = await Promise.all([page.waitForEvent('download'), game.tap('share-save')])
  const caughtPng = join(SCREENSHOTS, 'card-caught.png')
  await caughtDownload.saveAs(caughtPng)
  const meAfterCatch = await save(game)
  const caughtMonster = Object.values(meAfterCatch.monsters).find((m: any) => !prep.monsters[m.id]) as any
  await verifySharePng(caughtPng, homeUrl, ['share-secret-qr', caughtMonster.genome])

  await game.tap('back')
  await game.advance('scan')
  await game.waitScene('town')
  assert.equal(await page.locator('#overlay > *').count(), 0, 'no DOM overlay left after capture share')
  step('captured monster, shared 1080x1350 PNG with homepage QR, and closed cleanly')

  // 2. Capture another common wild monster and skip the share choice in one click.
  const gotSkip = await captureUntilSharePrompt(game, 'share-secret-qr-10')
  assert.ok(gotSkip, 'one-click skip after capture worked')
  await game.tap('skip')
  await game.advance('scan')
  await game.waitScene('town')
  step('skipped post-capture share prompt in one click')

  // 3. Populate one monster of each rarity (common, rare, epic, legendary) in save to test Party detail share across all 4 rarities & 3 languages.
  const stored = JSON.parse(await readFile(file, 'utf8'))
  const specimens: Array<{ id: string; rarity: Rarity; element: Element; family: number; level: number; nickname?: string }> = [
    { id: 'm-common', rarity: 'common', element: 'fire', family: 0, level: 8 },
    { id: 'm-rare', rarity: 'rare', element: 'water', family: 9, level: 16, nickname: '藍寶' },
    { id: 'm-epic', rarity: 'epic', element: 'electric', family: 12, level: 26 },
    { id: 'm-legendary', rarity: 'legendary', element: 'wood', family: 15, level: 35, nickname: '神木王' },
  ]
  stored.monsters = {}
  stored.party = ['m-common', 'm-rare', 'm-epic']
  for (const spec of specimens) {
    const genome = genomeWithRarity(spec.element, spec.family, spec.rarity)
    stored.monsters[spec.id] = {
      id: spec.id,
      genome,
      level: spec.level,
      exp: 0,
      hp: statsOf(genome, spec.level).hp,
      ...(spec.nickname ? { nickname: spec.nickname } : {}),
      caughtAt: Date.now(),
    }
  }
  await writeFile(file, JSON.stringify(stored))
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  // Grown monsters bring the one-time traits explanation, and the next visit the one about gear.
  await game.sees(/覺醒了特性/)
  await game.advance('party')
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.sees(/新功能/)
  await game.advance('party')

  // Open Party and export all 4 rarity cards in zh-TW.
  await game.tap('party')
  await game.waitScene('party')
  const slots = [
    { button: 'party-0', rarity: 'common' },
    { button: 'party-1', rarity: 'rare' },
    { button: 'party-2', rarity: 'epic' },
    { button: 'stored-0', rarity: 'legendary' },
  ] as const
  for (const [index, slot] of slots.entries()) {
    await game.tap(slot.button)
    await game.waitFor('share')
    if (index === 0) await game.shot('share-03-party-detail')
    await game.tap('share')
    await game.waitFor('share-save')
    await page.locator('img.saved-image').waitFor({ state: 'visible' })
    await page.waitForTimeout(200)
    await game.shot(`share-04-rarity-${slot.rarity}`)
    const [dl] = await Promise.all([page.waitForEvent('download'), game.tap('share-save')])
    const pngPath = join(SCREENSHOTS, `card-rarity-${slot.rarity}.png`)
    const thumbPath = join(SCREENSHOTS, `card-rarity-${slot.rarity}-390.png`)
    await dl.saveAs(pngPath)
    await verifySharePng(pngPath, homeUrl, [stored.monsters[`m-${slot.rarity}`].genome], thumbPath)
    await game.tap('back')
    await game.waitFor('share')
    await game.tap('back')
    await game.waitFor('party-0')
  }
  assert.equal(await page.locator('#overlay > *').count(), 0, 'no DOM overlay left after party shares')
  step('verified all 4 rarity share cards (1080x1350 + homepage QR)')

  // 4. Switch to English and Japanese and verify localized share cards (stage 3 epic without nickname so localized species name shows).
  for (const lang of ['en', 'ja'] as const) {
    await page.reload()
    await game.waitScene('title')
    await game.tap(`lang-${lang}`)
    await game.tap('start')
    await game.waitScene('town')
    await game.tap('party')
    await game.waitScene('party')
    await game.tap('party-2')
    await game.waitFor('share')
    await game.tap('share')
    await game.waitFor('share-save')
    await page.locator('img.saved-image').waitFor({ state: 'visible' })
    await page.waitForTimeout(200)
    await game.shot(`share-05-lang-${lang}`)
    const [dl] = await Promise.all([page.waitForEvent('download'), game.tap('share-save')])
    const pngPath = join(SCREENSHOTS, `card-lang-${lang}.png`)
    const thumbPath = join(SCREENSHOTS, `card-lang-${lang}-390.png`)
    await dl.saveAs(pngPath)
    await verifySharePng(pngPath, homeUrl, [stored.monsters['m-epic'].genome], thumbPath)
    await game.tap('back')
    await game.waitFor('share')
    await game.tap('back')
  }
  // Switch back to zh-TW for the multi-evolution check.
  await page.reload()
  await game.waitScene('title')
  await game.tap('lang-zh-TW')
  await game.tap('start')
  await game.waitScene('town')
  step('verified English and Japanese share cards')

  // 5. Multi-evolution in a single battle: both monsters evolve -> asked ONCE at the end with picker.
  const multiStored = JSON.parse(await readFile(file, 'utf8'))
  for (const id of ['m-common', 'm-rare']) {
    const mon = multiStored.monsters[id]
    Object.assign(mon, { level: 9, exp: expToNext(9) - 1, hp: statsOf(mon.genome, 9).hp })
  }
  multiStored.party = ['m-common', 'm-rare']
  await writeFile(file, JSON.stringify(multiStored))
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.walkTo(9, 20)
  await game.walkTo(7, 20)
  await game.step('right')
  await game.tap('a')
  await game.tap('yes')
  await game.waitScene('battle')

  let sawMultiPicker = false
  while ((await game.scene()).includes('battle')) {
    const ids = await game.ids()
    if (ids.includes('share') && ids.includes('share-1') && ids.includes('skip')) {
      sawMultiPicker = true
      await game.shot('share-06-multi-evolve-prompt')
      await game.tap('share-1')
      await game.waitFor('share-save')
      await page.locator('img.saved-image').waitFor({ state: 'visible' })
      await game.tap('back')
      break
    }
    if (ids.includes('fight')) await game.tap('fight').catch(() => {})
    else if (ids.includes('move-1')) await game.tap('move-1').catch(() => {})
    else if (ids.includes('move-0')) await game.tap('move-0').catch(() => {})
    else if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
    else await game.page.waitForTimeout(120)
  }
  assert.ok(sawMultiPicker, 'multi-evolution offered one combined share picker at the end')
  await game.advance('scan')
  await game.waitScene('town')
  assert.equal(await page.locator('#overlay > *').count(), 0, 'no DOM overlay left after battle share')
  step('multi-evolution prompted once with picker and cleaned up cleanly')

  assert.deepEqual(errors, [], 'browser console errors')
})
