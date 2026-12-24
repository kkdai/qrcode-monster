/** The organizer's page end to end: make an event, download its QR, play it, see the totals, switch it off. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { decodeQr, startAdmin } from '../../scripts/admin/server.ts'
import type { GameEvent } from '../../shared/src/index.ts'
import { generateEventKey, parseSigningKey } from '../../server/src/events.ts'
import { FileStore } from '../../server/src/store/file.ts'
import { fight, newPlayer, save } from '../actions.ts'
import { SCREENSHOTS } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const key = generateEventKey(1)
const HOUR = 3_600_000
const local = (time: number) => new Date(time + 8 * HOUR).toISOString().slice(0, 16)

await scenario(
  async ({ url, dataDir, work, step, open }) => {
    const store = new FileStore(dataDir)
    const admin = await startAdmin({ store, signing: parseSigningKey(key.privateKey), origin: url, project: null })
    const online = await startAdmin({ store, signing: parseSigningKey(key.privateKey), origin: url, project: 'demo-project' })
    try {
      const phone = await open(VIEWS.mobile)
      const browser = phone.context.browser()!
      const problems: string[] = []
      const openAdmin = async (address: string, width: number, height: number) => {
        const context = await browser.newContext({ viewport: { width, height }, acceptDownloads: true })
        const page = await context.newPage()
        page.on('pageerror', (error) => problems.push(error.message))
        // A live check before the field is filled answers 200, so any console error here is a real one.
        page.on('console', (entry) => entry.type() === 'error' && problems.push(entry.text()))
        await page.goto(address)
        return page
      }
      const page = await openAdmin(admin.url, 1280, 900)
      const shot = async (target: Page, name: string) => {
        await target.waitForTimeout(300)
        const wide = await target.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        assert.equal(wide, 0, `${name}: nothing sticks out sideways`)
        await target.screenshot({ path: join(SCREENSHOTS, `admin-${name}.png`) })
      }
      const click = (name: string | RegExp, scope = page.locator('body')) => scope.getByRole('button', { name, exact: typeof name === 'string' }).click()

      await page.getByText('本機測試').waitFor()
      assert.ok(!page.url().includes(admin.token), 'the token leaves the address bar')
      await page.getByText('還沒有活動').waitFor()

      await click('新增活動')
      await page.locator('#f-name-zh').fill('河岸燈籠市集限定相遇活動')
      await page.locator('#f-name-en').fill('Riverside Lantern Night Market Meetup')
      await page.locator('#f-name-ja').fill('川沿い灯籠ナイトマーケット限定イベント')
      await page.locator('#f-start').fill(local(Date.now() + 2 * HOUR))
      await page.locator('#f-end').fill(local(Date.now() + HOUR))
      await page.getByText('結束時間要晚於開始時間').waitFor()
      step('a reversed time is pointed out while typing')
      await page.locator('#f-start').fill(local(Date.now() - HOUR))
      await page.locator('#f-end').fill(local(Date.now() + 48 * HOUR))
      await page.locator('#f-limit').fill('2')
      await page.locator('#f-level').fill('5')
      await click('建立活動')
      await page.getByText('至少選一個怪獸家族').waitFor()
      // The family picker works from the keyboard.
      await page.locator('[data-family="fire-16"]').focus()
      await page.keyboard.press('Space')
      await page.locator('[data-family="water-18"]').click()
      await page.getByRole('spinbutton', { name: '祈光燈的機率比重' }).fill('3')
      await page.getByText('75%').waitFor()
      await shot(page, '01-form')
      await click('建立活動')
      const card = page.locator('.card', { hasText: '河岸燈籠市集' })
      await card.waitFor()
      const [created] = await store.listEvents()
      assert.deepEqual(created!.spawns.map((spawn) => [spawn.element, spawn.family, spawn.weight]), [['fire', 16, 3], ['water', 18, 1]])
      step('an event is made with pictures and live checks')

      await click('QR', card)
      await page.locator('dialog img.poster').waitFor()
      await shot(page, '02-qr')
      const download = async (label: string) => {
        const [file] = await Promise.all([page.waitForEvent('download'), click(label)])
        const path = join(work, file.suggestedFilename())
        await file.saveAs(path)
        return readFile(path)
      }
      const link = decodeQr(await download('下載 PNG'))!
      assert.ok(link.startsWith(`${url}/#event=`), 'the downloaded PNG decodes to this service')
      assert.match((await download('下載 SVG')).toString(), /<svg/)
      // Headless has no print dialog; the print stylesheet is what would reach the paper.
      await click('列印（A4）')
      await page.locator('#print-area .sheet img').waitFor({ state: 'attached' })
      await page.emulateMedia({ media: 'print' })
      await page.pdf({ path: join(work, 'poster.pdf'), preferCSSPageSize: true })
      const pages = (await readFile(join(work, 'poster.pdf'), 'latin1')).match(/\/Type\s*\/Page\b/g)!.length
      assert.equal(pages, 1, 'one event prints on one sheet')
      await shot(page, '03-print')
      await page.emulateMedia({ media: 'screen' })
      await click('關閉')

      await click('檢查', card)
      await page.locator('.checklist li').first().waitFor()
      await page.locator('.checklist li', { hasText: '遊戲伺服器認得這把鑰匙' }).and(page.locator('.ok')).waitFor()
      assert.equal(await page.locator('.checklist li.bad').count(), 1, 'only the localhost address needs attention')
      await shot(page, '04-checklist')
      await click('關閉')
      assert.deepEqual((await store.getEventStats(created!.eventId)), { scans: 0, participants: 0, captures: 0 }, 'checking counts no scan')
      step('the QR downloads, prints on one sheet and passes the checklist')

      // The player follows the QR exactly as a phone camera would.
      const { game, errors } = await open(VIEWS.mobile, { query: `#event=${link.split('#event=')[1]}` })
      await game.waitScene('title')
      await newPlayer(game, '阿燈', 'water')
      await game.waitScene('event')
      // A capture is a roll, so scan again until one lands; three misses make the next one certain.
      let scans = 1
      for (;;) {
        await game.tap('start-event')
        await game.waitScene('battle')
        await fight(game, 'capture')
        if ((await store.getEventStats(created!.eventId)).captures > 0) break
        assert.ok(scans++ < 6, 'the event monster can be captured')
        await game.tap('scan')
        await game.waitScene('scan')
        await game.tap('type')
        await game.page.locator('input[type=text]').fill(link)
        await game.tap('ok')
        await game.waitScene('event')
      }
      const { id } = await save(game)
      await click('重新整理')
      await card.locator('.totals', { hasText: `掃描人次${scans}參加人數1收服數1` }).waitFor()
      const everything = await page.locator('body').innerText()
      assert.ok(!everything.includes('阿燈') && !everything.includes(id), 'only totals are shown')
      await shot(page, '05-totals')
      step('a scan in the game shows up in the totals')

      // Started: only the end can move.
      assert.equal(await card.getByRole('button', { name: '修改' }).count(), 0)
      await click('延長', card)
      await page.locator('#f-end').fill(local(Date.now() + 72 * HOUR))
      await click('延長')
      await card.waitFor()
      assert.ok((await store.getEvent(created!.eventId))!.endsAt > created!.endsAt)

      await click('停用', card)
      await click('停用', page.locator('dialog'))
      await card.getByText('已停用').waitFor()
      await game.tap('scan')
      await game.waitScene('scan')
      await game.tap('type')
      await game.page.locator('input[type=text]').fill(link)
      await game.tap('ok')
      await game.waitScene('event')
      await game.sees(/已停用/)
      await game.shot('admin-06-game-refused')
      step('switched off, and the game refuses it')

      await click('複製一份', card)
      assert.equal(await page.locator('#f-name-zh').inputValue(), created!.name['zh-TW'])
      assert.equal(await page.locator('.chosen li').count(), 2)
      await page.locator('#f-end').fill(local(Date.now() + 24 * HOUR))
      await page.getByRole('checkbox').check()
      await click('建立活動')
      const copy = page.locator('.card', { hasText: '輪替 QR' })
      await click('現場畫面', copy)
      await page.locator('dialog.live img.poster').waitFor()
      await shot(page, '07-live')
      await click('關閉')
      step('a copy can rotate on screen')

      for (let index = 1; index <= 5; index++) {
        const event: GameEvent = { ...created!, eventId: `${index}`.repeat(16), name: { 'zh-TW': `第${index}站攤位`, en: `Stall ${index}`, ja: `屋台${index}` }, createdAt: index }
        await store.putEvent(event)
      }
      await click('路線')
      await click('新增路線')
      for (const [field, value] of [['name-zh', '夜市散步路線'], ['name-en', 'Night Market Walk'], ['name-ja', '夜市さんぽ'], ['title-zh', '夜市達人'], ['title-en', 'Night Owl'], ['title-ja', '夜市通']]) {
        await page.locator(`#f-${field}`).fill(value!)
      }
      await page.locator('#f-start').fill(local(Date.now() - HOUR))
      await page.locator('#f-end').fill(local(Date.now() + 48 * HOUR))
      for (let index = 1; index <= 5; index++) await page.locator('#f-stop-add').selectOption(`${index}`.repeat(16))
      await page.locator('summary', { hasText: '原本的' }).click()
      await page.locator('[data-family="wood-3"]').click()
      await click('建立路線')
      const routeCard = page.locator('.card', { hasText: '夜市散步路線' })
      await routeCard.waitFor()
      assert.equal(await routeCard.locator('tbody tr').count(), 5)
      await shot(page, '08-routes')
      await click('列印整條路線', routeCard)
      await page.locator('#print-area .sheet img').nth(4).waitFor({ state: 'attached' })
      await page.emulateMedia({ media: 'print' })
      await page.pdf({ path: join(work, 'route.pdf'), preferCSSPageSize: true })
      assert.equal((await readFile(join(work, 'route.pdf'), 'latin1')).match(/\/Type\s*\/Page\b/g)!.length, 5, 'one stop per sheet')
      await page.emulateMedia({ media: 'screen' })
      step('a route of five stops is made and printed')

      await click('操作紀錄')
      await page.getByRole('cell', { name: '停用活動' }).waitFor()
      for (const action of ['建立活動', '延長活動', '建立路線', '輸出 QR']) assert.ok(await page.getByRole('cell', { name: action }).count(), action)
      await shot(page, '09-log')

      const tablet = await openAdmin(online.url, 768, 1024)
      await tablet.getByText('線上　專案 demo-project').waitFor()
      await tablet.locator('.card').first().waitFor()
      await shot(tablet, '10-online-tablet')
      const target = tablet.locator('.card', { hasText: '第1站攤位' })
      await click('停用', target)
      await click('停用', tablet.locator('dialog'))
      await tablet.getByText('要改線上資料嗎？').waitFor()
      await shot(tablet, '11-online-confirm')
      await click('取消', tablet.locator('dialog'))
      assert.equal((await store.getEvent('1'.repeat(16)))!.disabled, false, 'live data waits for the second yes')
      await click('停用', target)
      await click('停用', tablet.locator('dialog'))
      await click('確定，改線上資料', tablet.locator('dialog'))
      await target.getByText('已停用').waitFor()
      await click('新增活動', tablet.locator('body'))
      await tablet.locator('[data-family="fire-16"]').click()
      await shot(tablet, '12-form-tablet')
      step('online mode is marked and asks twice; a tablet fits')

      assert.deepEqual(problems, [], 'admin page errors')
      assert.deepEqual(errors.filter((message) => !/400 \(Bad Request\)/.test(message)), [], 'game console errors')
    } finally {
      await admin.close()
      await online.close()
    }
  },
  { EVENT_PUBLIC_KEYS: key.publicKey },
)
