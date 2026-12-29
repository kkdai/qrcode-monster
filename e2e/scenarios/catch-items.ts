/** Catch items & same-QR pity: shop (7 items, 2 viewports, 3 languages), bag (7 items + back), pebble hint, cookie + pebble + reconnect, trainer block, and 3-miss pity capture. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ITEM_IDS, statsOf } from '../../shared/src/index.ts'
import { genomeOf } from '../../client/src/about/genome.ts'
import { fight, newPlayer, save, scanText } from '../actions.ts'
import type { Game, Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

async function settled(game: Game, name: string) {
  await game.page.waitForTimeout(350)
  await game.shot(name)
}

await scenario(async ({ url, dataDir, open, step }) => {
  const { context, game, page, errors } = await open(VIEWS.mobile)
  await newPlayer(game, '阿石', 'fire')
  await game.waitScene('town')
  await game.waitFor('scan')

  const initial = await save(game)
  assert.equal(initial.items.pebble, 3, 'new player starts with 3 pebbles')
  assert.equal(initial.items.cookie, 0, 'new player starts with 0 cookies')
  step('new player starts with 3 pebbles and 0 cookies')

  const file = join(dataDir, `${initial.id}.json`)
  const edit = async (change: (stored: any) => void) => {
    const stored = JSON.parse(await readFile(file, 'utf8'))
    change(stored)
    await writeFile(file, JSON.stringify(stored))
  }

  // Give enough coins and 1 Finder Mark so all 7 shop items can be bought and verified.
  await edit((stored) => {
    stored.coins = 2000
    stored.trainersBeaten = ['rookie', 'marketGuardian']
  })
  // Suppress one-time town/traits/gear stories for deterministic navigation.
  const seededWorld = JSON.stringify({
    [initial.id]: { visited: ['town'], storiesSeen: ['firstScanIntro', 'town', 'traitsIntro', 'gearIntro', 'buddyIntro'], marksShown: ['market'] },
  })
  await page.evaluate(([w]) => localStorage.setItem('qrm.world', w!), [seededWorld])
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.advance('scan')

  // 1. Walk to shop and buy all 7 items across both tabs.
  await game.walkTo(17, 12)
  await game.step('up')
  await game.tap('a')
  await game.waitScene('shop')
  await game.waitFor('buy-pebble')
  await settled(game, 'catch-01-shop-basic')

  for (const item of ['potion', 'pebble', 'cookie', 'capsule'] as const) {
    const before = (await save(game)).items[item]
    await game.tap(`buy-${item}`)
    await game.until(`bought ${item}`, async () => (await save(game)).items[item] === before + 1)
  }
  await game.tap('tab-more')
  await game.waitFor('buy-capsulePlus')
  await settled(game, 'catch-02-shop-more')
  for (const item of ['tonic', 'potionBig', 'capsulePlus'] as const) {
    const before = (await save(game)).items[item]
    await game.tap(`buy-${item}`)
    await game.until(`bought ${item}`, async () => (await save(game)).items[item] === before + 1)
  }
  const afterShop = await save(game)
  for (const item of ITEM_IDS) assert.ok(afterShop.items[item] >= 1, `bought ${item}`)
  await game.tap('back')
  await game.waitScene('town')
  step('bought all 7 items from shop across both tabs')

  // 2. Verify shop in 3 languages on 390x844 and 360x640 without overlap or small targets.
  const token = await page.evaluate(() => localStorage.getItem('qrm.token'))
  for (const view of [VIEWS.mobile, SMALL_VIEW]) {
    const phone = await open(view)
    for (const lang of ['zh-TW', 'en', 'ja'] as const) {
      await phone.page.evaluate(
        ([tok, l, pos, w]) => {
          localStorage.setItem('qrm.token', tok!)
          localStorage.setItem('qrm.lang', l!)
          localStorage.setItem('qrm.position', pos!)
          localStorage.setItem('qrm.world', w!)
        },
        [token, lang, JSON.stringify({ map: 'town', x: 17, y: 12, facing: 'up' }), seededWorld],
      )
      await phone.page.goto(`${url}/?e2e&lang=${lang}`)
      await phone.game.tap('start')
      await phone.game.waitScene('town')
      await phone.game.advance('a')
      await phone.game.tap('a')
      await phone.game.waitScene('shop')
      await phone.game.waitFor('buy-pebble')
      await settled(phone.game, `catch-shop-${lang}-basic`)
      await phone.game.tap('tab-more')
      await phone.game.waitFor('buy-tonic')
      await settled(phone.game, `catch-shop-${lang}-more`)
      await phone.game.tap('back')
      await phone.game.waitScene('town')
    }
    assert.deepEqual(phone.errors, [], `${view.name} shop console errors`)
    await phone.context.close()
  }
  step('verified shop in 3 languages on 390x844 and 360x640')

  // 3. One-time pebble hint (Lv.30 lead vs low-level grass monster) + verify it only shows once.
  await edit((stored) => {
    const lead = stored.monsters[stored.party[0]]
    lead.level = 30
    lead.hp = statsOf(lead.genome, 30).hp
    // Past first catch so normal capture odds, pebble hint, and 3-miss pity apply.
    stored.monsters.caught0 = { ...lead, id: 'caught0', level: 5, hp: statsOf(lead.genome, 5).hp }
    stored.items.pebble = 5
    stored.items.cookie = 3
    stored.items.capsule = 5
  })
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')
  // Walk to the edge of town grass (y=21, x=5..10) and step inside until a Lv.2-6 wild monster triggers the pebble hint.
  await game.walkTo(5, 20)
  await game.step('down')
  await page.waitForTimeout(300)
  for (let steps = 0; steps < 60 && !(await game.scene()).includes('battle'); steps++) {
    const dir = steps % 2 === 0 ? 'right' : 'left'
    if (!(await game.ids()).includes(`pad-${dir}`)) {
      await game.waitScene('battle')
      break
    }
    await game.step(dir)
    await page.waitForTimeout(300)
  }
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.sees(/用小石頭慢慢扣血/)
  await settled(game, 'catch-03-pebble-hint')
  await game.tap('run')
  await game.waitScene('town')
  await game.waitFor('scan')
  step('one-time pebble hint appeared in top message box')

  // 4. Wild QR battle: bag (7 items + back), feed cookie, throw pebble, reconnect preserves cookieTurns!
  const qrText = 'catch-items-cookie-test-qr'
  await scanText(game, qrText)
  await game.waitFor('fight')
  // Confirm one-time hint does NOT appear a second time.
  assert.ok(!(await game.texts()).some((text) => /用小石頭慢慢扣血/.test(text)), 'pebble hint does not reappear')
  await game.tap('bag')
  await game.waitFor('pebble')
  await game.waitFor('cookie')
  await settled(game, 'catch-04-bag')

  // Feed cookie -> eating badge shows 剩 2 回合.
  await game.tap('cookie')
  await game.waitFor('fight')
  await game.sees(/吃餅乾中.*2/)
  await settled(game, 'catch-05-eating')

  // Open bag while eating -> cookie must be disabled and prompt explains why; throw pebble while eating!
  await game.tap('bag')
  await game.waitFor('pebble')
  assert.ok(!(await game.ids()).includes('cookie'), 'cookie disabled while foe is eating')
  await game.sees(/正在吃餅乾/)
  await game.tap('pebble')
  await game.waitFor('fight')
  await game.sees(/吃餅乾中.*1/)
  step('fed cookie and threw pebble without interrupting eating')

  // Reload to verify reconnect preserves cookieTurns and cookiesUsed!
  await page.reload()
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.sees(/吃餅乾中.*1/)
  await settled(game, 'catch-06-reconnect-eating')
  await game.tap('run')
  await game.waitScene('town')
  await game.waitFor('scan')
  step('reconnect preserved cookie eating state')

  // 5. Trainer battle blocks pebble and cookie in bag.
  await game.walkTo(7, 20)
  await game.step('right')
  await game.tap('a')
  await game.tap('yes')
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.tap('bag')
  await game.waitFor('back')
  const trainerBagIds = await game.ids()
  assert.ok(!trainerBagIds.includes('pebble'), 'pebble disabled in trainer battle')
  assert.ok(!trainerBagIds.includes('cookie'), 'cookie disabled in trainer battle')
  await game.sees(/只能對野生怪獸使用/)
  await settled(game, 'catch-07-trainer-bag-blocked')
  await game.tap('back')
  await game.tap('forfeit')
  await game.tap('yes')
  await game.advance('scan')
  await game.waitScene('town')
  step('trainer battle greys out pebble and cookie with reason')

  // 6. Same-QR pity: show "已失手 2/3", then at 3 misses with 0 capsules show "這次一定抓得到！" and lend a capsule!
  const pityQr = 'catch-items-pity-qr-code'
  const pityGenome = await genomeOf(pityQr)
  await edit((stored) => {
    stored.scans[pityGenome] = { caught: false, lastDay: '2000-01-01', misses: 2 }
    stored.items.capsule = 5
  })
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')

  await scanText(game, pityQr)
  await game.waitFor('fight')
  await game.sees(/已失手 2\/3/)
  await settled(game, 'catch-08-pity-2of3')
  await game.tap('run')
  await game.waitScene('town')
  await game.waitFor('scan')

  // Now set misses = 3 and 0 capsules/capsulePlus -> must show "這次一定抓得到！" and lend 1 capsule that guarantees catch.
  await edit((stored) => {
    stored.scans[pityGenome] = { caught: false, lastDay: '2000-01-01', misses: 3 }
    stored.items.capsule = 0
    stored.items.capsulePlus = 0
  })
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')

  await scanText(game, pityQr)
  await game.waitFor('fight')
  await game.sees(/這次一定抓得到/)
  await settled(game, 'catch-09-pity-sure')
  await game.tap('bag')
  await game.waitFor('capsule')
  await game.tap('capsule')
  await fight(game, 'capture')

  const finalSave = await save(game)
  assert.equal(finalSave.scans[pityGenome]?.caught, true, 'pity QR was captured')
  assert.equal(finalSave.scans[pityGenome]?.misses, undefined, 'misses reset after capture')
  assert.equal(finalSave.items.capsule, 0, 'lent capsule was not kept')
  step('3-miss QR pity displayed opening notices, lent a capsule, guaranteed capture, and reset misses')

  assert.deepEqual(errors, [], 'no browser console errors')
  await context.close()
})
