/** Browser back-button leave guard e2e across 390x844 and 360x640 viewports. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { chromium, type Browser, type Page } from 'playwright'
import { enterTower, fight, newPlayer, save } from '../actions.ts'
import { Game, SCREENSHOTS, type Viewport } from '../driver.ts'
import { LAUNCH_ARGS, VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

async function decodePngQr(path: string): Promise<string> {
  const png = PNG.sync.read(await readFile(path))
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
  assert.ok(decoded?.data, `decoded QR from ${path}`)
  return decoded.data
}

/** Opens a page that visited `/about/` first so browser Back has a real previous page. */
async function openFromAbout(browser: Browser, url: string, view: Viewport, suffix = '') {
  const context = await browser.newContext({
    viewport: { width: view.width, height: view.height },
    deviceScaleFactor: view.scale,
    hasTouch: view.touch,
    isMobile: view.touch,
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(`${url}/about/`)
  await page.goto(`${url}/?e2e${suffix}`)
  return { context, page, errors, game: new Game(page, view) }
}

async function assertLeaveDialog(page: Page, expectedBody: RegExp, viewport: Viewport) {
  const dialog = page.locator('.qrm-leave-dialog[role="dialog"][aria-modal="true"]')
  await dialog.waitFor({ state: 'visible' })
  const title = await dialog.locator('#qrm-leave-title').textContent()
  const body = await dialog.locator('#qrm-leave-body').textContent()
  assert.equal(title, '要離開遊戲嗎？')
  assert.match(body ?? '', expectedBody)

  const stay = dialog.locator('button[data-leave-action="stay"]')
  const leave = dialog.locator('button[data-leave-action="leave"]')
  const focused = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset?.leaveAction)
  assert.equal(focused, 'stay', 'Keep playing button receives default focus')

  const box = await dialog.boundingBox()
  assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, 'dialog fits inside viewport')
  for (const btn of [stay, leave]) {
    if (await btn.isVisible()) {
      const rect = await btn.boundingBox()
      assert.ok(rect && rect.height >= 44 && rect.width >= 44, 'dialog button is at least 44px')
    }
  }

  // Verify the leave dialog is the topmost element at its center (above canvas, inputs, and image previews).
  const hitInsideDialog = await page.evaluate(() => {
    const el = document.querySelector('.qrm-leave-dialog') as HTMLElement | null
    if (!el) return false
    const r = el.getBoundingClientRect()
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return top !== null && el.contains(top)
  })
  assert.equal(hitInsideDialog, true, 'leave dialog sits above all underlying overlays')
}

async function shotLeave(page: Page, view: Viewport, name: string) {
  await page.waitForTimeout(220)
  await page.screenshot({ path: join(SCREENSHOTS, `${view.name}-${name}.png`) })
}

await scenario(async ({ url, work, step, open }) => {
  const browser = await chromium.launch({ args: LAUNCH_ARGS })
  try {
    // 1. Untouched Title screen does NOT intercept Back; /about/ is unaffected.
    const untouched = await openFromAbout(browser, url, VIEWS.mobile)
    await untouched.game.waitScene('title')
    await untouched.game.waitFor('start')
    await untouched.page.goBack()
    assert.ok(untouched.page.url().includes('/about/'), 'untouched title screen leaves directly on Back')
    assert.equal(await untouched.page.locator('.qrm-leave-dialog').count(), 0)
    await untouched.context.close()
    assert.deepEqual(untouched.errors, [])
    step('untouched title screen passes through on Back and /about/ is unaffected')

    // 2. Main 390x844 flow: Town, 5x stay without growing history, Esc, Scan input, PvE battle, Image preview.
    const a = await openFromAbout(browser, url, VIEWS.mobile)
    await newPlayer(a.game, '小安', 'fire')
    await a.game.waitScene('town')
    await a.game.waitFor('scan')
    const posBefore = await a.game.position()

    // Back in Town opens the leave dialog.
    await a.page.goBack()
    await assertLeaveDialog(a.page, /進度已經存好，隨時可以回來/, VIEWS.mobile)
    await shotLeave(a.page, VIEWS.mobile, 'leave-01-town')

    // Tapping the dimmed backdrop must not reach the game underneath.
    await a.page.touchscreen.tap(10, 10)
    await a.page.waitForTimeout(150)
    assert.equal(await a.page.locator('.qrm-leave-dialog').isVisible(), true)

    // Keep playing returns to Town with state intact.
    await a.page.locator('button[data-leave-action="stay"]').tap()
    await a.page.locator('.qrm-leave-dialog').waitFor({ state: 'hidden' })
    assert.equal(await a.game.scene(), 'town')
    assert.deepEqual(await a.game.position(), posBefore)

    // Pressing Escape also keeps playing and re-arms the guard.
    await a.page.goBack()
    await assertLeaveDialog(a.page, /進度已經存好/, VIEWS.mobile)
    await a.page.keyboard.press('Escape')
    await a.page.locator('.qrm-leave-dialog').waitFor({ state: 'hidden' })

    // 5 consecutive Back -> Keep playing cycles must NOT grow history.length.
    const lengthStart = await a.page.evaluate(() => history.length)
    for (let i = 0; i < 5; i++) {
      await a.page.goBack()
      await a.page.locator('.qrm-leave-dialog').waitFor({ state: 'visible' })
      await a.page.locator('button[data-leave-action="stay"]').tap()
      await a.page.locator('.qrm-leave-dialog').waitFor({ state: 'hidden' })
    }
    const lengthEnd = await a.page.evaluate(() => history.length)
    assert.equal(lengthEnd, lengthStart, 'history.length does not grow across 5 Back -> Keep playing cycles')
    step('town Back dialog, Esc, backdrop blocking, and 5x history.length stability verified')

    // 3. Scan text input overlay: Back covers input, Keep playing preserves typed text.
    await a.game.tap('scan')
    await a.game.waitScene('scan')
    await a.game.tap('type')
    const input = a.page.locator('input[type=text]')
    await input.waitFor({ state: 'visible' })
    await input.fill('leave-guard-wild-qr')
    await a.page.goBack()
    await assertLeaveDialog(a.page, /進度已經存好/, VIEWS.mobile)
    await shotLeave(a.page, VIEWS.mobile, 'leave-02-scan-input')
    await a.page.locator('button[data-leave-action="stay"]').tap()
    await a.page.locator('.qrm-leave-dialog').waitFor({ state: 'hidden' })
    assert.equal(await input.isVisible(), true, 'scan input remains open')
    assert.equal(await input.inputValue(), 'leave-guard-wild-qr', 'typed text is preserved')

    // 4. PvE Battle: Back shows accurate 5-min cancel warning, Keep playing resumes battle.
    await a.game.tap('ok')
    await a.game.waitScene('battle')
    await a.game.waitFor('fight')
    await a.page.goBack()
    await assertLeaveDialog(a.page, /5 分鐘.*取消/, VIEWS.mobile)
    await shotLeave(a.page, VIEWS.mobile, 'leave-03-battle-pve')
    await a.page.locator('button[data-leave-action="stay"]').tap()
    await a.page.locator('.qrm-leave-dialog').waitFor({ state: 'hidden' })
    assert.equal(await a.game.scene(), 'battle')
    await a.game.waitFor('fight')
    await fight(a.game, 'run')
    step('scan input and PvE battle Back guard verified')

    // 5. Image preview (Trainer Card PNG) + grab cardId & backup card URL for hash tests.
    await a.game.tap('menu')
    await a.game.waitScene('menu')
    await a.game.tap('trainer-card')
    await a.game.waitScene('my-card')
    await a.game.tap('make-card-img')
    await a.page.locator('img.saved-image').waitFor({ state: 'visible' })
    await a.page.goBack()
    await assertLeaveDialog(a.page, /進度已經存好/, VIEWS.mobile)
    await shotLeave(a.page, VIEWS.mobile, 'leave-04-image-preview')
    await a.page.locator('button[data-leave-action="stay"]').tap()
    await a.page.locator('.qrm-leave-dialog').waitFor({ state: 'hidden' })
    assert.equal(await a.page.locator('img.saved-image').isVisible(), true, 'image preview remains visible')
    const cardId = (await save(a.game)).card.id as string
    assert.ok(cardId, 'trainer cardId issued')

    await a.game.tap('back')
    await a.game.waitScene('my-card')
    await a.game.tap('back')
    await a.game.waitScene('menu')

    // Generate a real backup card QR so we can test #backup= hash stripping + Back.
    await a.game.tap('backup')
    await a.game.waitScene('backup')
    await a.game.tap('create-backup')
    await a.game.waitFor('save-backup')
    const [dl] = await Promise.all([a.page.waitForEvent('download'), a.game.tap('save-backup')])
    const backupPng = join(work, 'backup.png')
    await dl.saveAs(backupPng)
    const backupQr = await decodePngQr(backupPng)
    const backupHash = new URL(backupQr).hash
    assert.match(backupHash, /^#backup=/)
    await a.game.tap('back')
    await a.game.waitScene('menu')
    await a.game.tap('back')
    await a.game.waitScene('town')
    step('image preview Back guard verified')

    // 6. Live PvP Battle: Back shows accurate 30s loss warning, Keep playing preserves battle.
    const b = await open(VIEWS.mobile)
    await newPlayer(b.game, '小傑', 'water')
    await b.game.waitScene('town')
    await enterTower(a.game)
    await a.game.tap('create')
    const codeLine = await a.game.sees(/^[A-Z0-9]{5}$/)
    const roomCode = codeLine.trim()
    await enterTower(b.game)
    await b.game.tap('join')
    await b.page.locator('input[type=text]').fill(roomCode)
    await b.game.tap('ok')
    await Promise.all([a.game.waitScene('battle'), b.game.waitScene('battle')])
    await a.game.waitFor('fight')

    await a.page.goBack()
    await assertLeaveDialog(a.page, /30 秒.*算輸/, VIEWS.mobile)
    await shotLeave(a.page, VIEWS.mobile, 'leave-05-battle-pvp')
    await a.page.locator('button[data-leave-action="stay"]').tap()
    await a.page.locator('.qrm-leave-dialog').waitFor({ state: 'hidden' })
    assert.equal(await a.game.scene(), 'battle')
    await a.game.tap('forfeit')
    await a.game.tap('yes')
    await a.game.waitFor('leave')
    await a.game.tap('leave')
    await a.game.waitScene('lobby')
    await a.game.tap('back')
    await a.game.waitScene('town')
    step('live PvP 30s loss warning verified')

    // 7. Clicking "Leave" really navigates back to /about/.
    await a.page.goBack()
    await assertLeaveDialog(a.page, /進度已經存好/, VIEWS.mobile)
    await Promise.all([a.page.waitForURL((u) => u.pathname.startsWith('/about')), a.page.locator('button[data-leave-action="leave"]').tap()])
    assert.ok(a.page.url().includes('/about/'), 'Leave button navigates back to previous site')
    step('Leave button returned to /about/')

    // 8. bfcache / Forward return: no leftover dialog, guard re-arms cleanly, and double-Back leaves immediately.
    await a.page.goForward()
    await a.game.until('game ready after forward', async () => (await a.game.scene()).length > 0)
    assert.equal(await a.page.locator('.qrm-leave-dialog').count(), 0, 'no stale dialog after returning via Forward')
    // Also exercise the persisted pageshow path directly (WebSocket may disable Chromium bfcache).
    await a.page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    })
    assert.equal(await a.page.locator('.qrm-leave-dialog').count(), 0, 'no stale dialog after bfcache pageshow')

    // Interact so the guard re-arms, then press Back twice in a row to leave directly.
    if ((await a.game.scene()).includes('title')) {
      await a.game.tap('start')
      await a.game.waitScene('town')
    } else {
      await a.page.touchscreen.tap(180, 320)
    }
    await a.page.goBack()
    await assertLeaveDialog(a.page, /進度已經存好/, VIEWS.mobile)
    await a.page.goBack()
    await a.page.waitForURL((u) => u.pathname.startsWith('/about'))
    assert.ok(a.page.url().includes('/about/'), 'pressing Back twice while dialog is open leaves directly')
    await a.context.close()
    assert.deepEqual(a.errors, [])
    step('bfcache return and double-Back exit verified')

    // 9. Direct open (true new tab with history.length === 1): clicking Leave shows close-tab hint and keeps Keep playing.
    const opener = await browser.newContext({
      viewport: { width: VIEWS.mobile.width, height: VIEWS.mobile.height },
      deviceScaleFactor: VIEWS.mobile.scale,
      hasTouch: VIEWS.mobile.touch,
      isMobile: VIEWS.mobile.touch,
    })
    const launcher = await opener.newPage()
    await launcher.goto(`${url}/about/`)
    const [directPage] = await Promise.all([
      opener.waitForEvent('page'),
      launcher.evaluate((targetUrl) => window.open(targetUrl, '_blank', 'noopener'), `${url}/?e2e`),
    ])
    const directErrors: string[] = []
    directPage.on('console', (message) => {
      if (message.type() === 'error') directErrors.push(message.text())
    })
    directPage.on('pageerror', (error) => directErrors.push(String(error)))
    await directPage.waitForLoadState('load')
    const directGame = new Game(directPage, VIEWS.mobile)
    await directGame.waitScene('title')
    assert.equal(await directPage.evaluate(() => history.length), 1, 'direct open starts with history.length === 1')
    await directGame.tap('start')
    await directGame.waitScene('intro')
    await directPage.goBack()
    await assertLeaveDialog(directPage, /進度已經存好/, VIEWS.mobile)
    await directPage.locator('button[data-leave-action="leave"]').tap()
    const directBody = await directPage.locator('#qrm-leave-body').textContent()
    assert.match(directBody ?? '', /可以直接關閉這個分頁/)
    assert.equal(await directPage.locator('button[data-leave-action="leave"]').isVisible(), false)
    assert.equal(await directPage.locator('button[data-leave-action="stay"]').isVisible(), true)
    await shotLeave(directPage, VIEWS.mobile, 'leave-06-direct-close-tab')
    await directPage.locator('button[data-leave-action="stay"]').tap()
    await directPage.locator('.qrm-leave-dialog').waitFor({ state: 'hidden' })
    assert.equal(await directGame.scene(), 'intro')
    await opener.close()
    assert.deepEqual(directErrors, [])
    step('direct-open close-tab guidance verified')

    // 10. #card= link still works and Back does not restore #card= to the URL.
    await b.page.goto(`${url}/about/`)
    await b.page.goto(`${url}/?e2e#card=${cardId}`)
    await b.game.waitScene('card-view')
    assert.equal(await b.page.evaluate(() => location.hash), '', '#card= hash stripped')
    await b.page.touchscreen.tap(180, 320)
    await b.page.goBack()
    await assertLeaveDialog(b.page, /進度已經存好/, VIEWS.mobile)
    assert.equal(await b.page.evaluate(() => location.hash), '', '#card= does not reappear on Back')
    await b.page.locator('button[data-leave-action="stay"]').tap()
    await b.page.locator('.qrm-leave-dialog').waitFor({ state: 'hidden' })
    await b.context.close()
    assert.deepEqual(b.errors, [])
    step('#card= link works and stays stripped on Back')

    // 11. #backup= link still works and sensitive backup secret NEVER returns to URL on Back.
    const backupCheck = await openFromAbout(browser, url, VIEWS.mobile, backupHash)
    await backupCheck.game.waitScene('title')
    await backupCheck.game.waitFor('yes')
    assert.equal(await backupCheck.page.evaluate(() => location.hash), '', '#backup= hash stripped on load')
    await backupCheck.game.tap('cancel')
    await backupCheck.page.goBack()
    await assertLeaveDialog(backupCheck.page, /進度已經存好/, VIEWS.mobile)
    const hrefAfterBack = await backupCheck.page.evaluate(() => location.href)
    assert.equal(await backupCheck.page.evaluate(() => location.hash), '', '#backup= never reappears on Back')
    assert.ok(!hrefAfterBack.includes('backup'), 'backup secret never appears in URL after Back')
    await backupCheck.context.close()
    assert.deepEqual(backupCheck.errors, [])
    step('#backup= link works and secret never reappears in URL or history')

    // 12. 360x640 compact viewport verification.
    const small = await openFromAbout(browser, url, SMALL_VIEW)
    await newPlayer(small.game, '小晴', 'wood')
    await small.game.waitScene('town')
    await small.game.waitFor('scan')
    await small.page.goBack()
    await assertLeaveDialog(small.page, /進度已經存好/, SMALL_VIEW)
    await shotLeave(small.page, SMALL_VIEW, 'leave-01-town')
    await Promise.all([small.page.waitForURL((u) => u.pathname.startsWith('/about')), small.page.locator('button[data-leave-action="leave"]').tap()])
    assert.ok(small.page.url().includes('/about/'))
    await small.context.close()
    assert.deepEqual(small.errors, [])
    step('360x640 viewport dialog and Leave navigation verified')
  } finally {
    await browser.close()
  }
})
