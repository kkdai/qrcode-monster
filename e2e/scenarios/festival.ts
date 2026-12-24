/** Festivalal event on a moved clock: the town dresses up, three quests lead to one family, three languages. */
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
const FESTIVALS = { newyear: '2027-02-06', ghost: '2027-08-16', midautumn: '2027-09-15', christmas: '2027-12-25' }

await scenario(async ({ url, dataDir, step, open, server }) => {
  const { game, page, errors } = await open(VIEWS.mobile)
  await newPlayer(game, '阿節', 'water')
  await game.waitScene('town')
  await game.waitFor('scan')
  await page.waitForTimeout(800)
  await game.shot('festival-01-town')

  const openFestival = async () => {
    await game.tap('menu')
    await game.waitScene('menu')
    await game.tap('festival')
    await game.waitScene('festival')
  }
  await openFestival()
  await game.sees(/過年了/)
  await game.shot('festival-02-story')
  await game.advance('festival-story')
  await game.sees(/0\/3/)
  assert.ok(!(await game.ids()).includes('festival-meet'))
  await game.shot('festival-03-quests')
  await game.tap('back')
  await game.tap('back')
  await game.waitScene('town')

  await scanText(game, 'https://example.com/festival')
  await fight(game, 'run')
  const first = await save(game)
  assert.equal(first.festival.key, 'newyear:2027')
  assert.equal(first.festival.progress[2], 1, 'a first-day player moves a quest along')
  step('the quests count ordinary play')

  const file = join(dataDir, `${first.id}.json`)
  const edit = async (festival: object) => {
    const stored = JSON.parse(await readFile(file, 'utf8'))
    stored.festival = festival
    await writeFile(file, JSON.stringify(stored))
  }
  await edit({ key: 'newyear:2027', progress: [3, 1, 2], misses: 0, claimed: false })
  await openFestival()
  await game.waitFor('festival-meet')
  await game.shot('festival-04-ready')
  await game.tap('festival-meet')
  await game.waitScene('battle')
  await fight(game, 'run')
  await openFestival()
  await game.waitFor('festival-meet')
  step('running away keeps the encounter waiting')

  await edit({ key: 'newyear:2027', progress: [3, 1, 2], misses: 3, claimed: false })
  await game.tap('back')
  await game.tap('festival')
  await game.sees(/一定會成功/)
  await game.tap('festival-meet')
  await game.waitScene('battle')
  await fight(game, 'capture')
  const after = await save(game)
  assert.equal(after.festival.claimed, true)
  assert.ok(Object.values(after.monsters as Record<string, { genome: string }>).some((monster) => familyKeyOf(monster.genome) === 'fire-21'))
  await openFestival()
  await game.sees(/今年已經和牠相遇了/)
  assert.ok(!(await game.ids()).includes('festival-meet'))
  step('the festival family joins once')

  const account = await page.evaluate(() => localStorage.getItem('qrm.token'))
  for (const [festival, date] of Object.entries(FESTIVALS)) {
    await server.stop()
    env.TEST_NOW = `${date}T12:00:00+08:00`
    await server.start()
    for (const view of [VIEWS.mobile, SMALL_VIEW]) {
      const phone = await open(view)
      let visit = 0
      for (const lang of ['zh-TW', 'en', 'ja'] as const) {
        await edit({ key: `${festival}:2027`, progress: [2, 1, 1], misses: 0, claimed: false })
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
        if (lang === 'zh-TW') await phone.game.shot(`festival-town-${festival}`)
        await phone.game.tap('menu')
        await phone.game.tap('festival')
        await phone.game.waitScene('festival')
        // The story shows by itself on the first visit of this browser.
        await phone.page.waitForTimeout(500)
        if (await phone.game.ids().then((ids) => ids.includes('next'))) {
          await phone.game.shot(`festival-story-${festival}-${lang}`)
          await phone.game.advance('festival-story')
        }
        await phone.game.waitFor('festival-story')
        await phone.page.waitForTimeout(300)
        await phone.game.shot(`festival-screen-${festival}-${lang}`)
      }
      assert.deepEqual(phone.errors, [], `${view.name} console errors`)
      await phone.context.close()
    }
    step(`${festival} in three languages on two phone sizes`)
  }

  assert.deepEqual(errors.filter((message) => !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(message)), [], 'browser console errors')
}, env)
