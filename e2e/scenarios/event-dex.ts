/** Event monsters: the event dex stays hidden until one is owned, then shows it in the dex, the party and on a share card. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { familyGenome, statsOf } from '../../shared/src/index.ts'
import { newPlayer, save } from '../actions.ts'
import { SCREENSHOTS } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

await scenario(async ({ open, step, dataDir }) => {
  const { game, errors, page } = await open({ ...VIEWS.mobile, name: 'event-dex' })
  await newPlayer(game, '小燈', 'fire')
  await game.waitScene('town')
  await game.tap('dex')
  await game.waitScene('dex')
  assert.ok(!(await game.ids()).includes('tab-event'), 'no event tab before the first event monster')
  await game.tap('back')
  await game.waitScene('town')
  step('event dex hidden without event monsters')

  const me = await save(game)
  const file = join(dataDir, `${me.id}.json`)
  const stored = JSON.parse(await readFile(file, 'utf8'))
  const genome = familyGenome('fire', 16)
  stored.monsters.ev = { id: 'ev', genome, level: 26, exp: 0, hp: statsOf(genome, 26).hp, caughtAt: Date.now() }
  stored.party = ['ev']
  delete stored.families['fire-16']
  await writeFile(file, JSON.stringify(stored))

  const enter = async () => {
    await page.reload()
    await game.tap('start')
    await game.waitScene('town')
  }
  // Each visit explains one new feature, traits first and then gear.
  await enter()
  await game.sees(/覺醒了特性/)
  await game.advance('party')
  await enter()
  await game.sees(/新功能/)
  await game.advance('party')

  for (const lang of ['zh-TW', 'en', 'ja'] as const) {
    await page.reload()
    await game.waitScene('title')
    await game.tap(`lang-${lang}`)
    await game.tap('start')
    await game.waitScene('town')
    await game.advance('dex')
    await game.tap('dex')
    await game.waitScene('dex')
    await game.tap('tab-event')
    await game.waitFor('fam-16')
    await page.waitForTimeout(350)
    await game.shot(`01-grid-${lang}`)
    await game.tap('fam-16')
    await game.waitFor('back')
    await page.waitForTimeout(300)
    await game.shot(`02-owned-${lang}`)
    await game.tap('back')
    await game.waitFor('fam-17')
    await game.tap('fam-17')
    await game.waitFor('back')
    await page.waitForTimeout(300)
    await game.shot(`03-unmet-${lang}`)
    await game.tap('back')
    await game.waitFor('el-water')
    await game.tap('el-water')
    await game.waitFor('fam-16')
    await page.waitForTimeout(300)
    await game.shot(`04-water-${lang}`)
    await game.tap('back')
    await game.waitScene('town')
  }
  step('event dex in three languages')

  await page.reload()
  await game.waitScene('title')
  await game.tap('lang-zh-TW')
  await game.tap('start')
  await game.waitScene('town')
  await game.tap('party')
  await game.waitScene('party')
  await game.tap('party-0')
  await game.waitFor('share')
  await game.shot('05-detail')
  await game.tap('share')
  await game.waitFor('share-save')
  await page.locator('img.saved-image').waitFor({ state: 'visible' })
  const [download] = await Promise.all([page.waitForEvent('download'), game.tap('share-save')])
  await download.saveAs(join(SCREENSHOTS, 'card-event.png'))
  step('party detail and share card of an event monster')

  assert.deepEqual(errors, [], 'browser console errors')
})
