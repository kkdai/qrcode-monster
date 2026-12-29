/** Storage management flow: lock/unlock, shards & crafting entry, epic/legendary double confirm, batch release, 3 presets & missing member, 120-monster smooth scroll, 3 languages, 390x844 & 360x640. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ELEMENTS,
  RARITIES,
  familyKeyOf,
  speciesOf,
  statsOf,
  withFamily,
  type Element,
  type Genome,
  type Rarity,
} from '../../shared/src/index.ts'
import { newPlayer, save } from '../actions.ts'
import type { Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

function genomeFor(element: Element, rarity: Rarity, family: number): Genome {
  const byte1 = rarity === 'common' ? 0x10 : rarity === 'rare' ? 0xb0 : rarity === 'epic' ? 0xf0 : 0xff
  const base = `00${byte1.toString(16).padStart(2, '0')}0012141618000102030405060708090a0b0c0d0e0f101112131415161718`
  const g = withFamily(base, element, family)
  assert.equal(speciesOf(g).rarity, rarity)
  return g
}

await scenario(async ({ dataDir, open, step }) => {
  const { game, page, errors } = await open(VIEWS.mobile)
  await newPlayer(game, '小倉', 'fire')
  await game.waitScene('town')

  // Seed 120 monsters (mix of elements, rarities, levels, locked, party, presets) to exercise full capacity & smooth scroll.
  const initial = await save(game)
  const file = join(dataDir, `${initial.id}.json`)
  const stored = JSON.parse(await readFile(file, 'utf8'))
  const starterId = stored.party[0] as string
  stored.monsters = {}

  // Put 3 distinct monsters in party (Lv.24 awake, Lv.15 locked trait preview, Lv.22 awake w/ 6 action buttons) + 117 in storage = 120 total.
  const leadGenome = genomeFor('fire', 'rare', 0)
  const youngGenome = genomeFor('water', 'rare', 1)
  const mateGenome = genomeFor('wood', 'epic', 2)
  stored.monsters[starterId] = { id: starterId, genome: leadGenome, level: 24, exp: 0, hp: statsOf(leadGenome, 24).hp, caughtAt: 1000, locked: true }
  stored.monsters['m-young'] = { id: 'm-young', genome: youngGenome, level: 15, exp: 0, hp: statsOf(youngGenome, 15).hp, caughtAt: 1001 }
  stored.monsters['m-mate'] = { id: 'm-mate', genome: mateGenome, level: 22, exp: 0, hp: statsOf(mateGenome, 22).hp, caughtAt: 1002, nickname: '綠長老' }
  stored.party = [starterId, 'm-young', 'm-mate']
  stored.families[familyKeyOf(leadGenome)] = 2
  stored.families[familyKeyOf(youngGenome)] = 2
  stored.families[familyKeyOf(mateGenome)] = 2

  // Dedicated test specimens with high levels so they sit at top when sorted by level desc.
  const specimens: Array<{ id: string; el: Element; rar: Rarity; fam: number; lv: number; locked?: boolean; nick?: string }> = [
    { id: 'm-legend', el: 'wood', rar: 'legendary', fam: 4, lv: 48, nick: '巨木王' },
    { id: 'm-epic', el: 'electric', rar: 'epic', fam: 5, lv: 46, nick: '雷電使' },
    { id: 'm-locked', el: 'fire', rar: 'rare', fam: 6, lv: 44, locked: true, nick: '紅守衛' },
    { id: 'm-common-1', el: 'water', rar: 'common', fam: 2, lv: 42 },
    { id: 'm-common-2', el: 'fire', rar: 'common', fam: 3, lv: 41 },
    { id: 'm-common-3', el: 'wood', rar: 'common', fam: 7, lv: 40 },
    { id: 'm-alt', el: 'electric', rar: 'rare', fam: 8, lv: 39, nick: '電狐' },
  ]
  for (const [idx, s] of specimens.entries()) {
    const g = genomeFor(s.el, s.rar, s.fam)
    stored.monsters[s.id] = {
      id: s.id,
      genome: g,
      level: s.lv,
      exp: 0,
      hp: statsOf(g, s.lv).hp,
      ...(s.locked ? { locked: true } : {}),
      ...(s.nick ? { nickname: s.nick } : {}),
      caughtAt: 2000 + idx,
    }
    stored.families[familyKeyOf(g)] = 3
  }

  // Fill remaining 110 monsters up to 120 total.
  for (let i = 0; i < 110; i++) {
    const el = ELEMENTS[i % ELEMENTS.length]!
    const rar = RARITIES[i % 3]! // common/rare/epic
    const lv = 5 + (i % 30)
    const g = genomeFor(el, rar, i % 16)
    const id = `bulk-${i}`
    stored.monsters[id] = { id, genome: g, level: lv, exp: 0, hp: statsOf(g, lv).hp, caughtAt: 100 + i }
    stored.families[familyKeyOf(g)] = Math.max(stored.families[familyKeyOf(g)] ?? 0, 1)
  }
  assert.equal(Object.keys(stored.monsters).length, 120)

  // Put a preset with a missing member in slot 2 so UI & apply handling are tested end-to-end.
  stored.presets = [
    { name: '', ids: [] },
    { name: '雷電隊', ids: ['m-alt'] },
    { name: '舊組合', ids: ['m-mate', 'deleted-ghost'] },
  ]
  await writeFile(file, JSON.stringify(stored))
  // A seeded high-level save has already seen the one-time traits intro dialog (same as e2e/actions.ts).
  const seededWorld = JSON.stringify({ [initial.id]: { storiesSeen: ['firstScanIntro', 'traitsIntro', 'gearIntro', 'buddyIntro'] } })
  await page.evaluate((w) => (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage.setItem('qrm.world', w), seededWorld)
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')

  // 1. Open Party -> Presets: rename slot 0, save current party, apply slot 2 (skips missing), apply slot 0 back.
  await game.tap('party')
  await game.waitScene('party')
  await game.shot('s3c-01-party')

  await game.tap('presets')
  await game.waitScene('presets')
  await game.sees(/有 1 隻已不存在/)
  await game.shot('s3c-02-presets')

  await game.tap('preset-rename-0')
  await page.locator('input[type=text]').fill('主力火隊')
  await game.tap('ok')
  await game.sees(/主力火隊/)

  await game.tap('preset-save-0')
  await game.sees(/已儲存目前隊伍/)

  // Apply preset 2 (contains 1 valid + 1 missing member) -> skips missing cleanly.
  await game.tap('preset-apply-2')
  await game.sees(/略過 1 隻/)
  assert.deepEqual((await save(game)).party, ['m-mate'])

  // One-tap apply preset 0 -> restores [starterId, m-young, m-mate].
  await game.tap('preset-apply-0')
  await game.sees(/已套用隊伍組合/)
  assert.deepEqual((await save(game)).party, [starterId, 'm-young', 'm-mate'])
  await game.shot('s3c-03-presets-applied')
  await game.tap('back')
  await game.waitScene('party')
  step('verified presets save, rename, missing-member apply, and one-tap restore')

  // 2. Open Storage with 120 monsters: verify shard bar & crafting entry, smooth scrolling, filter & sort.
  await game.tap('storage-manage')
  await game.waitScene('storage')
  await game.sees(/點這裡製作裝備/)
  await game.sees(/120/)
  await game.shot('s3c-04-storage-120')

  // Scroll down with button & wheel to verify virtualized 120-monster list scrolls smoothly.
  await game.tap('scroll-down')
  await game.tap('scroll-down')
  await page.mouse.move(195, 420)
  await page.mouse.wheel(0, 500)
  await page.waitForTimeout(200)
  await game.shot('s3c-05-storage-scrolled')
  await game.tap('scroll-up')
  await game.tap('scroll-up')
  await page.mouse.wheel(0, -800)
  await page.waitForTimeout(200)

  // Filter: unlocked only + element filter + rarity filter + sort.
  await game.tap('filter-unlock')
  await game.waitFor('storage-0')
  await game.tap('filter-el')
  await game.tap('el-electric')
  await game.waitFor('storage-0')
  await game.shot('s3c-06-storage-filtered')
  await game.tap('filter-el')
  await game.tap('el-all')
  await game.tap('filter-unlock')
  await game.tap('sort-btn')
  await game.tap('sort-rarity_desc')
  await game.waitFor('storage-0')
  await game.tap('sort-btn')
  await game.tap('sort-level_desc')
  await game.waitFor('storage-0')
  step('verified 120-monster scrolling, filtering, and sorting')

  // 3. Single monster detail: verify locked monster cannot be released, unlock -> toggle lock, then release epic with double confirmation!
  // Sorted by level_desc: storage-0 = m-legend (Lv.48), storage-1 = m-epic (Lv.46), storage-2 = m-locked (Lv.44).
  await game.tap('storage-2')
  await game.waitFor('lock')
  await game.shot('s3c-07-storage-detail')
  await game.tap('release')
  await game.sees(/已鎖定/)
  await game.advance('lock')
  await game.tap('lock') // unlock m-locked
  await game.sees(/已解除鎖定/)
  assert.equal((await save(game)).monsters['m-locked'].locked, undefined)

  // Release m-legend (legendary, Lv.48 -> wood 24 shards): requires TWO confirmations.
  const dexBefore = (await save(game)).families
  await game.tap('storage-0')
  await game.waitFor('release')
  await game.tap('release')
  await game.waitFor('release-confirm')
  await game.sees(/木 \+24/)
  await game.shot('s3c-08-release-confirm-1')
  await game.tap('release-confirm')
  await game.waitFor('release-confirm-2')
  await game.sees(/傳說/)
  await game.shot('s3c-09-release-confirm-2')
  await game.tap('release-confirm-2')
  await game.sees(/獲得碎片/)
  const afterLegend = await save(game)
  assert.equal(afterLegend.monsters['m-legend'], undefined)
  assert.equal(afterLegend.shards.wood, 24)
  assert.deepEqual(afterLegend.families, dexBefore, 'dex unchanged after release')
  step('verified lock protection and legendary double confirmation')

  // 4. Batch release: select m-epic (storage-0) + m-common-1 (storage-2) + m-common-2 (storage-3) -> overview -> 2nd confirm -> shards added, dex unchanged.
  await game.tap('select-mode')
  await game.waitFor('select-cancel')
  await game.tap('storage-0') // m-epic (Lv.46, electric -> 8+4 = 12)
  await game.tap('storage-2') // m-common-1 (Lv.42, water -> 1+4 = 5)
  await game.tap('storage-3') // m-common-2 (Lv.41, fire -> 1+4 = 5)
  await game.waitFor('batch-release')
  await game.shot('s3c-10-batch-select')

  await game.tap('batch-release')
  await game.waitFor('release-confirm')
  await game.sees(/批次放生總覽/)
  await game.sees(/不可放生/)
  await game.shot('s3c-11-batch-overview')
  await game.tap('release-confirm')
  await game.waitFor('release-confirm-2')
  await game.sees(/史詩／傳說/)
  await game.tap('release-confirm-2')
  await game.sees(/已放生 3 隻/)

  const afterBatch = await save(game)
  assert.equal(afterBatch.monsters['m-epic'], undefined)
  assert.equal(afterBatch.monsters['m-common-1'], undefined)
  assert.equal(afterBatch.monsters['m-common-2'], undefined)
  assert.deepEqual(afterBatch.shards, { fire: 5, water: 5, electric: 12, wood: 24 })
  assert.deepEqual(afterBatch.families, dexBefore, 'dex unchanged after batch release')
  assert.equal(Object.keys(afterBatch.monsters).length, 116)
  step('verified batch release overview, double confirm, shard payout, and dex preservation')

  // 5. Verify both 390x844 and 360x640 viewports across zh-TW, en, and ja for Party detail (Lv<20 & Lv>=20 with 6 buttons) and Storage detail (Lv<20 & Lv>=20).
  const token = await page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token'))
  for (const view of [VIEWS.mobile, SMALL_VIEW]) {
    for (const lang of ['zh-TW', 'en', 'ja'] as const) {
      const check = await open(view)
      await check.page.evaluate(
        ([t, l, w]) => {
          const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
          s.setItem('qrm.token', t!)
          s.setItem('qrm.lang', l!)
          s.setItem('qrm.world', w!)
        },
        [token, lang, seededWorld],
      )
      await check.page.reload()
      await check.game.waitScene('title')
      await check.game.tap('start')
      await check.game.waitScene('town')

      await check.game.tap('party')
      await check.game.waitScene('party')
      if (view === SMALL_VIEW) await check.game.shot(`s3c-360-${lang}-party`)

      // Party detail: Lv.15 (<20 trait preview, 6 buttons) & Lv.22 (>=20 awakened trait + desc, 6 buttons).
      await check.game.tap('party-1')
      await check.game.waitFor('lock')
      await check.game.shot(`s3c-${view.width}-${lang}-party-detail-lv15`)
      await check.game.tap('back')
      await check.game.waitFor('party-2')

      await check.game.tap('party-2')
      await check.game.waitFor('lock')
      await check.game.shot(`s3c-${view.width}-${lang}-party-detail-lv22`)
      await check.game.tap('back')
      await check.game.waitFor('presets')

      if (view === SMALL_VIEW) {
        await check.game.tap('presets')
        await check.game.waitScene('presets')
        await check.game.shot(`s3c-360-${lang}-presets`)
        await check.game.tap('back')
        await check.game.waitScene('party')
      }

      // Storage detail: Lv>=20 (storage-0, Lv.44) & Lv<20 (sort level_asc -> storage-0, Lv.5).
      await check.game.tap('storage-manage')
      await check.game.waitScene('storage')
      if (view === SMALL_VIEW) await check.game.shot(`s3c-360-${lang}-storage`)

      await check.game.tap('storage-0')
      await check.game.waitFor('lock')
      await check.game.shot(`s3c-${view.width}-${lang}-storage-detail-lv44`)
      await check.game.tap('back')
      await check.game.waitFor('sort-btn')

      await check.game.tap('sort-btn')
      await check.game.tap('sort-level_asc')
      await check.game.waitFor('storage-0')
      await check.game.tap('storage-0')
      await check.game.waitFor('lock')
      await check.game.shot(`s3c-${view.width}-${lang}-storage-detail-lv5`)
      await check.game.tap('back')

      assert.deepEqual(check.errors, [], `${view.width} ${lang} browser console errors`)
      await check.context.close()
    }
  }
  step('verified 390x844 and 360x640 party/storage detail layouts across zh-TW, en, and ja')

  assert.deepEqual(errors, [], 'mobile browser console errors')
})
