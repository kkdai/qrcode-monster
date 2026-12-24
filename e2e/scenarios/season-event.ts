/** Seasonal event on a moved clock: the town dresses up, three quests lead to one family, three languages. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { familyKeyOf } from '../../shared/src/index.ts'
import { fight, newPlayer, save, scanText } from '../actions.ts'
import type { Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }
// Only a server that is not in production reads TEST_NOW.
const env = { NODE_ENV: 'test', SERVE_CLIENT: '1', TEST_NOW: '2027-02-06T12:00:00+08:00' }
const SEASONS = { newyear: '2027-02-06', ghost: '2027-08-16', midautumn: '2027-09-15', christmas: '2027-12-25' }

await scenario(async ({ url, dataDir, step, open, server }) => {
  const { game, page, errors } = await open(VIEWS.mobile)
  await newPlayer(game, '阿節', 'water')
  await game.waitScene('town')
  await game.waitFor('scan')
  await page.waitForTimeout(800)
  await game.shot('season-01-town')

  const openSeason = async () => {
    await game.tap('menu')
    await game.waitScene('menu')
    await game.tap('season')
    await game.waitScene('season')
  }
  await openSeason()
  await game.sees(/過年了/)
  await game.shot('season-02-story')
  await game.advance('season-story')
  await game.sees(/0\/3/)
  assert.ok(!(await game.ids()).includes('season-meet'))
  await game.shot('season-03-quests')
  await game.tap('back')
  await game.tap('back')
  await game.waitScene('town')

  await scanText(game, 'https://example.com/season')
  await fight(game, 'run')
  const first = await save(game)
  assert.equal(first.season.key, 'newyear:2027')
  assert.equal(first.season.progress[2], 1, 'a first-day player moves a quest along')
  step('the quests count ordinary play')

  const file = join(dataDir, `${first.id}.json`)
  const edit = async (season: object) => {
    const stored = JSON.parse(await readFile(file, 'utf8'))
    stored.season = season
    await writeFile(file, JSON.stringify(stored))
  }
  await edit({ key: 'newyear:2027', progress: [3, 1, 2], misses: 0, claimed: false })
  await openSeason()
  await game.waitFor('season-meet')
  await game.shot('season-04-ready')
  await game.tap('season-meet')
  await game.waitScene('battle')
  await fight(game, 'run')
  await openSeason()
  await game.waitFor('season-meet')
  step('running away keeps the encounter waiting')

  await edit({ key: 'newyear:2027', progress: [3, 1, 2], misses: 3, claimed: false })
  await game.tap('back')
  await game.tap('season')
  await game.sees(/一定會成功/)
  await game.tap('season-meet')
  await game.waitScene('battle')
  await fight(game, 'capture')
  const after = await save(game)
  assert.equal(after.season.claimed, true)
  assert.ok(Object.values(after.monsters as Record<string, { genome: string }>).some((monster) => familyKeyOf(monster.genome) === 'fire-21'))
  await openSeason()
  await game.sees(/今年已經和牠相遇了/)
  assert.ok(!(await game.ids()).includes('season-meet'))
  step('the festival family joins once')

  const account = await page.evaluate(() => localStorage.getItem('qrm.token'))
  for (const [season, date] of Object.entries(SEASONS)) {
    await server.stop()
    env.TEST_NOW = `${date}T12:00:00+08:00`
    await server.start()
    for (const view of [VIEWS.mobile, SMALL_VIEW]) {
      const phone = await open(view)
      let visit = 0
      for (const lang of ['zh-TW', 'en', 'ja'] as const) {
        await edit({ key: `${season}:2027`, progress: [2, 1, 1], misses: 0, claimed: false })
        await phone.page.evaluate(
          ([token, language]) => {
            localStorage.setItem('qrm.token', token!)
            localStorage.setItem('qrm.lang', language!)
          },
          [account, lang],
        )
        await phone.page.goto(`${url}/?e2e&v=${++visit}`)
        await phone.game.waitScene('title')
        await phone.game.tap('start')
        await phone.game.waitScene('town')
        await phone.game.advance('scan')
        await phone.page.waitForTimeout(900)
        if (lang === 'zh-TW') await phone.game.shot(`season-town-${season}`)
        await phone.game.tap('menu')
        await phone.game.tap('season')
        await phone.game.waitScene('season')
        // The story shows by itself on the first visit of this browser.
        await phone.page.waitForTimeout(500)
        if (await phone.game.ids().then((ids) => ids.includes('next'))) {
          await phone.game.shot(`season-story-${season}-${lang}`)
          await phone.game.advance('season-story')
        }
        await phone.game.waitFor('season-story')
        await phone.page.waitForTimeout(300)
        await phone.game.shot(`season-screen-${season}-${lang}`)
      }
      assert.deepEqual(phone.errors, [], `${view.name} console errors`)
      await phone.context.close()
    }
    step(`${season} in three languages on two phone sizes`)
  }

  assert.deepEqual(errors.filter((message) => !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(message)), [], 'browser console errors')
}, env)
