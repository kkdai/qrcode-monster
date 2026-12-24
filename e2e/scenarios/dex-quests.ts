/** Daily quests and family dex: check quests, fight to advance progress, inspect family dex, details, milestones, and QR log. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ELEMENTS, familyGenome, familyKeyOf } from '../../shared/src/index.ts'
import { fight, newPlayer, save, scanText } from '../actions.ts'
import { VIEWS, scenario } from '../harness.ts'

await scenario(async ({ open, step, dataDir }) => {
  const { context, game, errors, page } = await open({ ...VIEWS.mobile, name: 'dex-quests' })

  await newPlayer(game, '小晴', 'fire')
  await game.waitScene('town')
  await game.waitFor('quests')
  await page.waitForTimeout(400)
  await game.shot('01-town')
  step('entered town with quests button')

  await game.tap('quests')
  await game.waitScene('quests')
  await game.sees(/每日委託/)
  await game.sees(/距離台北午夜重置/)
  await page.waitForTimeout(300)
  await game.shot('02-quests-before')
  await game.tap('back')
  await game.waitScene('town')
  step('viewed daily quests before battle')

  // Scan and capture a common QR monster (advances scan/catch and populates QR log + family dex).
  const samples = [
    'https://example.com/qr-code-monster/3',
    'dex-quests-qr-a',
    'dex-quests-qr-b',
    'dex-quests-qr-c',
  ]
  let caught = false
  for (let i = 0; i < samples.length && !caught; i++) {
    await scanText(game, samples[i]!)
    await fight(game, 'capture')
    caught = (await save(game)).party.length > 1
    if (!caught) {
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
  assert.ok(caught, 'captured a scanned QR monster')

  // Heal before challenging the rookie trainer so our party wins reliably.
  await game.page.evaluate(async () => {
    const token = (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token')
    await fetch('/api/heal', { method: 'POST', headers: { authorization: `Bearer ${token}` } })
  })

  // Beat the rookie trainer (advances win/trainer/levelUp).
  await game.walkTo(9, 20)
  await game.walkTo(7, 20)
  await game.step('right')
  await game.tap('a')
  await game.tap('yes')
  await game.waitScene('battle')
  await fight(game, 'attack')

  const afterBattle = await save(game)
  assert.ok(afterBattle.quests.progress.some((p: number) => p > 0), 'quest progress advanced after battles')
  await page.waitForTimeout(300)
  await game.shot('03-town-after')
  step('fought battles and advanced quests')

  await game.tap('quests')
  await game.waitScene('quests')
  await page.waitForTimeout(300)
  await game.shot('04-quests-after')
  await game.tap('back')
  await game.waitScene('town')
  step('viewed updated daily quests')

  // Open Dex (Family tab by default), check grid, switch element, open 3-stage detail.
  await game.tap('dex')
  await game.waitScene('dex')
  await game.sees(/\/64/)
  await page.waitForTimeout(350)
  await game.shot('05-dex-family')

  await game.tap('fam-0')
  await game.waitFor('back')
  await game.sees(/第 1 階/)
  await page.waitForTimeout(300)
  await game.shot('06-dex-detail')
  await game.tap('back')
  await page.waitForTimeout(250)

  await game.tap('el-water')
  await game.waitFor('fam-0')
  await page.waitForTimeout(250)
  await game.shot('07-dex-water')

  // Switch to QR Log tab and verify original scan history works.
  await game.tap('tab-qr')
  await game.sees(/遇見/)
  await page.waitForTimeout(300)
  await game.shot('08-dex-qr')
  await game.tap('back')
  await game.waitScene('town')
  step('checked family dex, 3-stage detail, and QR log tab')

  // Reach 8 families to verify milestone title & claim button flow in UI.
  const me = await save(game)
  const file = join(dataDir, `${me.id}.json`)
  const stored = JSON.parse(await readFile(file, 'utf8'))
  for (let i = 0; i < 8; i++) {
    const el = ELEMENTS[i % ELEMENTS.length]!
    const key = familyKeyOf(familyGenome(el, Math.floor(i / ELEMENTS.length)))
    stored.families[key] ??= 1
  }
  await writeFile(file, JSON.stringify(stored))
  await page.reload()
  await game.waitScene('title')
  await game.tap('start')
  await game.waitScene('town')

  await game.tap('dex')
  await game.waitScene('dex')
  await game.sees(/見習收藏家/)
  await game.waitFor('claim')
  await page.waitForTimeout(300)
  await game.shot('09-dex-milestone')
  const beforeClaim = await save(game)
  await game.tap('claim')
  await game.sees(/領取圖鑑里程碑獎勵/)
  await game.tap('next')
  await game.waitScene('dex')
  const afterClaim = await save(game)
  assert.equal(afterClaim.dexClaimed, 1)
  assert.equal(afterClaim.coins, beforeClaim.coins + 200)
  assert.equal(afterClaim.items.capsule, beforeClaim.items.capsule + 2)
  step('claimed dex milestone in UI')

  assert.deepEqual(errors, [], 'browser console errors')
  await context.close()
})
