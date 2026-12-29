/** Stamp route: each stop's QR stamps once, a full card gives a title and one promised family, three languages. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { familyKeyOf, type GameEvent, type GameRoute } from '../../shared/src/index.ts'
import { generateEventKey, parseSigningKey, signEventToken } from '../../server/src/events.ts'
import { FileStore } from '../../server/src/store/file.ts'
import { fight, newPlayer, save } from '../actions.ts'
import type { Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }
const key = generateEventKey(1)
const signing = parseSigningKey(key.privateKey)
const HOUR = 3_600_000
const ids = Array.from({ length: 10 }, (_, index) => index.toString(16).repeat(16))
const stopName = (index: number) => ({ 'zh-TW': `老街口第${index + 1}號郵筒旁`, en: `Old Street Mailbox No. ${index + 1}`, ja: `旧街の郵便ポスト${index + 1}番` })
const route = (routeId: string, stops: number): GameRoute => ({
  routeId,
  name: { 'zh-TW': '老街散步集章大冒險路線', en: 'Old Street Walking Stamp Adventure', ja: '旧街さんぽスタンプ大冒険ルート' },
  title: { 'zh-TW': '老街散步家', en: 'Old Street Walker', ja: '旧街さんぽの達人' },
  stops: ids.slice(0, stops).map((eventId, index) => ({ eventId, name: stopName(index) })),
  startsAt: Date.now() - HOUR,
  endsAt: Date.now() + 240 * HOUR,
  reward: { element: 'wood', family: 17 },
  createdAt: Date.now(),
})

await scenario(
  async ({ url, dataDir, step, open }) => {
    const store = new FileStore(dataDir)
    for (const [index, eventId] of ids.entries()) {
      const event: GameEvent = {
        eventId,
        name: stopName(index),
        startsAt: Date.now() - HOUR,
        endsAt: Date.now() + 240 * HOUR,
        limit: 1,
        level: 8,
        spawns: [{ element: 'fire', family: 16, weight: 1 }],
        disabled: false,
        rotating: false,
        createdAt: Date.now(),
      }
      await store.putEvent(event)
    }
    const short = route('a'.repeat(16), 5)
    await store.putRoute(short)
    const link = (index: number) => `${url}/#event=${signEventToken(signing, ids[index]!)}`

    const { game, page, errors } = await open(VIEWS.mobile, { query: `#event=${signEventToken(signing, ids[0]!)}` })
    await newPlayer(game, '阿章', 'water')
    await game.waitScene('event')
    await game.waitFor('stamp-ok')
    await game.sees(/1 \/ 5/)
    await page.waitForTimeout(600)
    await game.shot('route-01-first-stamp')
    await game.tap('stamp-ok')
    await game.waitFor('start-event')
    await game.tap('back')
    await game.waitScene('town')
    await game.advance('scan')
    step('a scanned stop is stamped without a capture')

    const scan = async (index: number) => {
      await game.tap('scan')
      await game.waitScene('scan')
      await game.tap('type')
      await page.locator('input[type=text]').fill(link(index))
      await game.tap('ok')
      await game.waitScene('event')
    }
    await scan(0)
    await game.waitFor('start-event')
    assert.ok(!(await game.ids()).includes('stamp-ok'), 'the same stop stamps once')
    await game.tap('back')
    await game.waitScene('town')

    for (let index = 1; index < 5; index++) {
      await scan(index)
      await game.waitFor('stamp-ok')
      await game.tap('stamp-ok')
      if (index === 4) {
        await game.sees(/路線走完了/)
        await game.advance('start-event')
      }
      await game.waitFor('start-event')
      await game.tap('back')
      await game.waitScene('town')
    }
    const stamped = await save(game)
    assert.equal(stamped.titles.length, 1)
    assert.equal((await store.getRouteStats(short.routeId)).done, 1)
    step('five stops in any order complete the route once')

    await game.tap('menu')
    await game.waitScene('menu')
    await game.shot('route-02-menu')
    await game.tap('routes')
    await game.waitScene('routes')
    await game.waitFor('route-meet')
    await page.waitForTimeout(500)
    await game.shot('route-03-complete')
    await game.tap('route-meet')
    await game.waitScene('battle')
    await fight(game, 'capture')
    const after = await save(game)
    const wanted = Object.values(after.monsters as Record<string, { genome: string }>).filter((monster) => familyKeyOf(monster.genome) === 'wood-17')
    assert.equal(wanted.length, 1, 'the promised family joined')
    assert.equal(after.routes[short.routeId].claimed, true)
    step('the promised family can be captured once')

    // Ten stops is the most a screen has to hold.
    const long = route('b'.repeat(16), 10)
    long.endsAt -= HOUR
    await store.putRoute(long)
    const account = await page.evaluate(() => localStorage.getItem('qrm.token'))
    const file = join(dataDir, `${after.id}.json`)
    for (const view of [VIEWS.mobile, SMALL_VIEW]) {
      const phone = await open(view)
      let visit = 0
      for (const lang of ['zh-TW', 'en', 'ja'] as const) {
        const stored = JSON.parse(await readFile(file, 'utf8'))
        delete stored.routes[long.routeId]
        stored.titles = stored.titles.slice(0, 1)
        // Undo the crowded card the previous view ended on.
        stored.trainersBeaten = []
        await writeFile(file, JSON.stringify(stored))
        await phone.page.evaluate(
          ([token, language]) => {
            localStorage.setItem('qrm.token', token!)
            localStorage.setItem('qrm.lang', language!)
          },
          [account, lang],
        )
        await phone.page.goto(`${url}/?e2e&v=${++visit}#event=${signEventToken(signing, ids[9]!)}`)
        await phone.game.waitScene('event')
        await phone.game.waitFor('stamp-ok')
        await phone.page.waitForTimeout(900)
        await phone.game.shot(`route-stamp-${lang}`)
        await phone.game.tap('stamp-ok')
        await phone.game.waitFor('start-event')
        await phone.page.waitForTimeout(300)
        await phone.game.shot(`route-event-${lang}`)
        await phone.game.tap('back')
        await phone.game.waitScene('town')
        await phone.game.advance('menu')
        await phone.game.tap('menu')
        await phone.game.waitScene('menu')
        await phone.page.waitForTimeout(400)
        await phone.game.shot(`route-menu-${lang}`)
        await phone.game.tap('routes')
        await phone.game.waitFor('route-next')
        await phone.page.waitForTimeout(300)
        await phone.game.shot(`route-long-${lang}`)
        await phone.game.tap('route-next')
        // The claimed route shows its button switched off, so wait for the page itself.
        await phone.game.sees(/已經收服了|Already captured|つかまえました/)
        await phone.page.waitForTimeout(300)
        await phone.game.shot(`route-done-${lang}`)
      }

      // A route title beside a season title, the tower and the dex: the card keeps two.
      const crowded = JSON.parse(await readFile(file, 'utf8'))
      crowded.titles = [{ routeId: long.routeId, title: long.name }]
      crowded.season.title = 'master'
      crowded.trainersBeaten = ['towerGuardian']
      await writeFile(file, JSON.stringify(crowded))
      for (const lang of ['zh-TW', 'en', 'ja'] as const) {
        await phone.page.evaluate(
          ([language, player]) => {
            localStorage.setItem('qrm.lang', language!)
            // The tower's ending and the other one-off explanations would stand in front.
            localStorage.setItem('qrm.world', JSON.stringify({ [player!]: { storiesSeen: ['firstScanIntro', 'ending', 'traitsIntro', 'gearIntro', 'buddyIntro', 'townIntro'] } }))
          },
          [lang, after.id],
        )
        await phone.page.goto(`${url}/?e2e&v=${++visit}`)
        await phone.game.waitScene('title')
        await phone.game.tap('start')
        await phone.game.waitScene('town')
        await phone.game.waitFor('menu')
        await phone.game.tap('menu')
        await phone.game.tap('trainer-card')
        await phone.game.waitFor('make-card-img')
        await phone.page.waitForTimeout(400)
        await phone.game.shot(`route-card-${lang}`)
        await phone.game.tap('make-card-img')
        await phone.game.waitFor('save-card')
        await phone.page.waitForTimeout(400)
        await phone.game.shot(`route-card-image-${lang}`)
      }
      assert.deepEqual(phone.errors, [], `${view.name} console errors`)
      await phone.context.close()
    }
    step('three languages on two phone sizes')

    assert.deepEqual(errors, [], 'browser console errors')
  },
  { EVENT_PUBLIC_KEYS: key.publicKey },
)
