/** One player, from the title screen through every single-player screen. */
import assert from 'node:assert/strict'
import { chmod, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import QRCode from 'qrcode'
import { expToNext, statsOf } from '../shared/src/index.ts'
import { fight, save, scanText } from './actions.ts'
import type { Viewport } from './driver.ts'
import type { Scenario } from './harness.ts'

export async function play({ open, step, dataDir, work }: Scenario, view: Viewport) {
  const { context, game, errors, page } = await open(view)
  const sent: string[] = []
  page.on('request', (request) => sent.push(request.url() + (request.postData() ?? '')))
  page.on('websocket', (socket) => socket.on('framesent', (frame) => sent.push(String(frame.payload))))
  await page.reload()

  await game.waitScene('title')
  await game.waitFor('start')
  await page.waitForTimeout(500)
  await game.shot('01-title')
  await game.tap('start')
  await game.waitScene('intro')
  await game.waitFor('next')
  await page.waitForTimeout(1500)
  await game.shot('02-intro')
  await game.advance('ok')
  await page.locator('input[type=text]').fill(view.touch ? '小光' : 'Robin')
  await game.shot('03-name')
  await game.tap('ok')
  await game.waitFor('starter-fire')
  await page.waitForTimeout(300)
  await game.shot('04-starter')
  await game.tap('starter-fire')
  await game.tap('yes')
  await game.waitScene('town')
  await game.advance('scan')
  await page.waitForTimeout(500)
  await game.shot('05-town')
  step('created a player')

  await game.walkTo(10, 14)
  await game.shot('06-town-walk')
  await game.walkTo(9, 13)
  await game.step('left')
  await game.tap('a')
  await page.waitForTimeout(900)
  await game.shot('07-dialog')
  await game.advance('scan')
  assert.equal(await page.locator('#overlay > *').count(), 0, 'no DOM left behind')
  step('walked and talked')

  // Manual entry until a capture succeeds; capsules can fail.
  let caught = false
  for (let attempt = 1; attempt <= 6 && !caught; attempt++) {
    await scanText(game, `e2e secret payload ${view.name} ${attempt}`)
    if (attempt === 1) {
      await game.waitFor('fight')
      await game.shot('08-battle')
      await game.tap('fight')
      await game.waitFor('move-0')
      await game.shot('09-moves')
      await game.tap('move-0')
      await page.waitForTimeout(750)
      await game.shot('10-attack')
      await game.waitFor('fight')
      await game.tap('bag')
      await game.waitFor('capsule')
      await game.shot('11-bag')
      await game.tap('capsule')
      await page.waitForTimeout(1300)
      await game.shot('12-capture')
    }
    await fight(game, 'capture')
    caught = (await save(game)).party.length > 1
    if (!caught && (await save(game)).items.capsule === 0) {
      // Restock the way a player would, without walking to the shop yet.
      await game.page.evaluate(async () => {
        const token = (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token')
        const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
        await fetch('/api/heal', { method: 'POST', headers })
        await fetch('/api/shop', { method: 'POST', headers, body: JSON.stringify({ item: 'capsule', qty: 2 }) })
      })
      await page.reload()
      await game.tap('start')
      await game.waitScene('town')
    }
  }
  assert.ok(caught, 'captured a monster')
  step('scanned by text, fought and captured')
  assert.ok(!sent.some((body) => body.includes('secret payload')), 'the QR text never leaves the browser')

  const image = join(work, `${view.name}.png`)
  await QRCode.toFile(image, `e2e image payload ${view.name}`, { width: 320 })
  await game.tap('scan')
  await game.waitScene('scan')
  await page.waitForTimeout(600)
  await game.shot('13-scan')
  await page.locator('input[type=file]').setInputFiles(image)
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.shot('14-battle-image')
  await fight(game, 'run')
  assert.ok(!sent.some((body) => body.includes('image payload')))
  step('scanned an uploaded image')

  await game.walkTo(9, 20)
  await game.walkTo(7, 20)
  await game.step('right')
  await game.tap('a')
  await game.tap('yes')
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.shot('15-trainer')
  await fight(game, 'attack')
  await page.waitForTimeout(400)
  await game.shot('16-after-trainer')
  step('battled a trainer')

  await game.tap('party')
  await game.waitScene('party')
  await page.waitForTimeout(400)
  await game.shot('17-party')
  await game.tap('party-1')
  await game.waitFor('name-memories')
  await page.waitForTimeout(300)
  await game.shot('18-detail')
  await game.tap('name-memories')
  await game.tap('rename')
  await page.locator('input[type=text]').fill('Nibs')
  await game.tap('ok')
  await game.waitFor('lead')
  await game.tap('lead')
  await game.waitFor('back')
  await game.tap('back')
  await page.waitForTimeout(300)
  await game.tap('back')
  await game.waitScene('town')
  const party = await save(game)
  assert.equal(party.monsters[party.party[0]].nickname, 'Nibs')
  step('managed the party')

  await game.tap('dex')
  await game.waitScene('dex')
  await page.waitForTimeout(400)
  await game.shot('19-dex')
  await game.tap('back')
  await game.waitScene('town')

  await game.walkTo(17, 12)
  await game.step('up')
  await game.tap('a')
  await game.waitScene('shop')
  await page.waitForTimeout(300)
  const before = await save(game)
  await game.tap('buy-potion')
  await game.until('the purchase', async () => (await save(game)).items.potion === before.items.potion + 1)
  await page.waitForTimeout(400)
  await game.shot('20-shop')
  await game.tap('back')
  await game.waitScene('town')
  step('bought a potion')

  await game.walkTo(4, 12)
  await game.step('up')
  await game.tap('a')
  await game.tap('yes')
  await page.waitForTimeout(900)
  await game.shot('21-heal')
  await game.advance('scan')
  step('healed at the clinic')

  // One experience point short of the first evolution, to watch it happen.
  const me = await save(game)
  const file = join(dataDir, `${me.id}.json`)
  const stored = JSON.parse(await readFile(file, 'utf8'))
  const lead = stored.monsters[stored.party[0]]
  Object.assign(lead, { level: 9, exp: expToNext(9) - 1, hp: statsOf(lead.genome, 9).hp })
  await writeFile(file, JSON.stringify(stored))
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.walkTo(9, 20)
  await game.walkTo(7, 20)
  await game.step('right')
  await game.tap('a')
  await game.tap('yes')
  await game.waitScene('battle')
  const seen = new Set<string>()
  while ((await game.scene()).includes('battle')) {
    const ids = await game.ids()
    if (ids.includes('fight')) await game.tap('fight')
    else if (ids.includes('move-1')) {
      await game.tap('move-1')
      if (!seen.has('hit')) {
        await page.waitForTimeout(500)
        await game.shot('24-hit')
        seen.add('hit')
      }
    } else if (ids.length === 1 && ids[0] === 'next') {
      await page.waitForTimeout(900)
      const box = await game.targets()
      // The level panel's button is small; the message boxes cover the whole screen.
      const kind = box[0] && box[0].h < 100 ? 'level' : 'message'
      if (kind === 'level' && !seen.has('level')) {
        await game.shot('25-level-up')
        seen.add('level')
      }
      await game.tap('next').catch(() => {})
      if (kind === 'message' && seen.has('level') && !seen.has('evolution')) {
        // That tap dismissed "something is happening", so the animation is running now.
        await page.waitForTimeout(1500)
        await game.shot('26-evolving')
        await game.waitFor('next')
        await page.waitForTimeout(1200)
        await game.shot('27-evolved')
        seen.add('evolution')
      }
    } else if (ids.includes('skip')) await game.tap('skip').catch(() => {})
    else await page.waitForTimeout(150)
  }
  assert.ok(seen.has('level') && seen.has('evolution'), 'level-up panel and evolution shown')
  assert.equal((await save(game)).monsters[me.party[0]].level >= 10, true)
  await game.advance('scan')
  step('levelled up and evolved')

  const expected = await save(game)
  await page.reload()
  await game.waitScene('title')
  await game.tap('lang-en')
  await page.waitForTimeout(500)
  await game.shot('22-title-continue')
  await game.tap('start')
  await game.waitScene('town')
  assert.deepEqual(await save(game), expected)
  step('reloaded and continued')

  await scanText(game, `resume ${view.name}`)
  await game.waitFor('fight')
  await page.reload()
  await game.waitScene('battle')
  await game.waitFor('fight')
  assert.equal(await game.scene(), 'battle', 'no other screen runs under the battle')
  step('resumed a battle after reload')

  // The save cannot be written when this battle ends.
  await chmod(dataDir, 0o500)
  try {
    await game.tap('run')
    await game.waitScene('town')
    await game.waitFor('next')
    await page.waitForTimeout(1500)
    await game.shot('23-save-failed')
  } finally {
    await chmod(dataDir, 0o700)
  }
  await game.advance('scan')
  step('returned to town when saving failed')

  // The server logs the forced failure; the browser console must stay clean.
  assert.deepEqual(errors, [], 'browser console errors')
  await context.close()
}
