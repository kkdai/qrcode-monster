/** Official event QR: a new player arrives by link and captures, every refusal says why, three languages on two phones. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isEventGenome, type GameEvent } from '../../shared/src/index.ts'
import { generateEventKey, parseSigningKey, signEventToken, slotOf } from '../../server/src/events.ts'
import { FileStore } from '../../server/src/store/file.ts'
import { fight, newPlayer, save, scanText } from '../actions.ts'
import type { Game, Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }
const key = generateEventKey(1)
const signing = parseSigningKey(key.privateKey)

const HOUR = 3_600_000
const event = (id: string, change: Partial<GameEvent> = {}): GameEvent => ({
  eventId: id.repeat(16),
  name: {
    'zh-TW': '河岸燈籠市集限定相遇活動',
    en: 'Riverside Lantern Night Market Meetup',
    ja: '川沿い灯籠ナイトマーケット限定イベント',
  },
  startsAt: Date.now() - HOUR,
  endsAt: Date.now() + 48 * HOUR,
  limit: 2,
  level: 12,
  spawns: [{ element: 'fire', family: 16, weight: 1 }],
  disabled: false,
  rotating: false,
  createdAt: Date.now(),
  ...change,
})

async function settled(game: Game, name: string) {
  await game.page.waitForTimeout(400)
  await game.shot(name)
}

await scenario(
  async ({ url, dataDir, step, open }) => {
    const store = new FileStore(dataDir)
    const events = {
      main: event('a'),
      soon: event('b', { startsAt: Date.now() + HOUR }),
      over: event('c', { endsAt: Date.now() - 1 }),
      off: event('d', { disabled: true }),
      rotating: event('e', { rotating: true }),
    }
    for (const entry of Object.values(events)) await store.putEvent(entry)
    const token = (entry: GameEvent, slot?: number) => signEventToken(signing, entry.eventId, slot)
    const link = (value: string) => `${url}/#event=${value}`
    const main = token(events.main)

    // A visitor without a save follows the link a phone camera opened.
    const { game, page, errors } = await open(VIEWS.mobile, { query: `#event=${main}` })
    await game.waitScene('title')
    assert.ok(!page.url().includes('event='), 'token leaves the address bar')
    await newPlayer(game, '阿燈', 'water')
    await game.waitScene('event')
    await game.waitFor('start-event')
    await game.sees(/還可以收服 2 隻/)
    await settled(game, 'event-01-new-player')
    step('new player reaches the event after making a character')

    const { id } = await save(game)
    const file = join(dataDir, `${id}.json`)
    const edit = async (change: (stored: any) => void) => {
      const stored = JSON.parse(await readFile(file, 'utf8'))
      change(stored)
      await writeFile(file, JSON.stringify(stored))
    }
    await edit((stored) => {
      stored.events = { [events.main.eventId]: { captures: 0, misses: 3, endsAt: events.main.endsAt } }
    })
    await page.reload()
    await game.waitScene('event')
    await game.waitFor('start-event')
    await game.sees(/一定會成功/)
    await settled(game, 'event-02-sure')
    step('a reload keeps the event, and three misses promise the next capsule')

    await game.tap('start-event')
    await game.waitScene('battle')
    await fight(game, 'capture')
    const caught = Object.values((await save(game)).monsters as Record<string, { genome: string }>).filter((monster) => isEventGenome(monster.genome))
    assert.equal(caught.length, 1, 'the event monster was captured')
    step('scan to capture')

    const enterText = async (text: string) => {
      await game.tap('scan')
      await game.waitScene('scan')
      await game.tap('type')
      await page.locator('input[type=text]').fill(text)
      await game.tap('ok')
    }
    await enterText(link(main))
    await game.waitScene('event')
    await game.sees(/還可以收服 1 隻/)
    await game.tap('start-event')
    await game.waitScene('battle')
    await fight(game, 'run')
    await enterText(link(main))
    await game.waitScene('event')
    await game.sees(/還可以收服 1 隻/)
    await game.tap('back')
    await game.waitScene('town')
    step('running away costs nothing')

    const refused = async (text: string, reason: RegExp, name: string) => {
      await enterText(text)
      await game.sees(reason)
      await settled(game, name)
      await game.advance('scan')
      await game.waitScene('town')
    }
    await edit((stored) => {
      stored.events[events.main.eventId].captures = 2
    })
    await refused(link(main), /收服次數用完了/, 'event-03-used-up')
    await refused(link(token(events.soon)), /還沒開始/, 'event-04-not-started')
    await refused(link(token(events.over)), /已經結束/, 'event-05-ended')
    await refused(link(token(events.off)), /已停用/, 'event-06-disabled')
    await refused(link(token(events.rotating, slotOf(Date.now()) - 5)), /已過期/, 'event-07-expired')
    await refused(link(`${main.slice(0, 40)}${main[40] === 'A' ? 'B' : 'A'}${main.slice(41)}`), /內容不正確/, 'event-08-altered')

    // Cut short, it is turned down before leaving the scanner and never becomes a monster.
    await enterText(link(main.slice(0, 50)))
    await game.sees(/內容不正確/)
    await game.advance('type')
    assert.ok((await game.scene()).includes('scan'), 'stays on the scanner')
    await game.tap('back')
    await game.waitScene('town')

    await enterText(link(token(events.rotating, slotOf(Date.now()))))
    await game.waitScene('event')
    await game.waitFor('start-event')
    await game.tap('back')
    await game.waitScene('town')
    step('each refusal names its reason, and a live rotating code is accepted')

    await scanText(game, `https://other.example/#event=${main}`)
    await game.waitFor('run')
    await game.tap('run')
    await game.waitScene('town')
    await game.advance('scan')
    step('the same text on another domain is an ordinary monster')

    await edit((stored) => {
      stored.events = {}
    })
    const account = await page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token'))
    for (const view of [VIEWS.mobile, SMALL_VIEW]) {
      const phone = await open(view)
      let visit = 0
      for (const lang of ['zh-TW', 'en', 'ja'] as const) {
        await phone.page.evaluate(
          ([token, language]) => {
            const storage = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
            storage.setItem('qrm.token', token!)
            storage.setItem('qrm.lang', language!)
          },
          [account, lang],
        )
        await phone.page.goto(`${url}/?e2e&v=${++visit}#event=${main}`)
        await phone.game.waitScene('event')
        await phone.game.waitFor('start-event')
        await settled(phone.game, `event-preview-${lang}`)
        await phone.page.goto(`${url}/?e2e&v=${++visit}#event=${token(events.rotating, slotOf(Date.now()) - 5)}`)
        await phone.game.waitScene('event')
        await phone.game.waitFor('next')
        await phone.page.waitForTimeout(1800)
        await settled(phone.game, `event-expired-${lang}`)
      }
      assert.deepEqual(phone.errors.filter((message) => !/400 \(Bad Request\)/.test(message)), [], `${view.name} console errors`)
      await phone.context.close()
    }
    step('three languages on two phone sizes')

    assert.deepEqual(errors.filter((message) => !/400 \(Bad Request\)/.test(message)), [], 'browser console errors')
  },
  { EVENT_PUBLIC_KEYS: key.publicKey },
)
