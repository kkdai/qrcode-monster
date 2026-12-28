/** Backup card creation, unsaved leave guard, QR decoding, image restore, session takeover, replay rejection, #backup= link restore, and unfinished restore recovery. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { fight, newPlayer, save, scanText } from '../actions.ts'
import { VIEWS, scenario } from '../harness.ts'

async function decodePngQr(path: string): Promise<string> {
  const png = PNG.sync.read(await readFile(path))
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
  assert.ok(decoded?.data, `decoded QR code from ${path}`)
  return decoded.data
}

/** Filters expected HTTP/network console logs produced during deliberate invalidation or network-loss checks. */
async function allowErrors(errors: string[], pattern: RegExp, run: () => Promise<void>) {
  const before = errors.length
  await run()
  const added = errors.splice(before)
  errors.push(...added.filter((text) => !pattern.test(text)))
}

await scenario(async ({ url, work, step, open }) => {
  const a = await open(VIEWS.mobile)
  await a.game.waitScene('title')
  await a.game.waitFor('restore')
  await a.game.shot('backup-01-title')

  // Create player A and build real progress (capture a monster so party, monsters, and capsules change).
  await newPlayer(a.game, '小美', 'water')
  await a.game.waitScene('town')
  await scanText(a.game, 'backup-e2e-wild-1')
  await fight(a.game, 'capture')
  step('created player A with progress')

  // Open menu and backup card explanation screen.
  await a.game.tap('menu')
  await a.game.waitScene('menu')
  await a.game.sees(/尚未備份/)
  await a.game.shot('backup-02-menu')

  await a.game.tap('backup')
  await a.game.waitScene('backup')
  await a.game.waitFor('create-backup')
  await a.game.shot('backup-03-explain')
  assert.equal((await save(a.game)).hasBackup, false, 'backup API is not called until player presses create')

  // Generate backup card PNG.
  await a.game.tap('create-backup')
  await a.game.waitFor('save-backup')
  await a.page.locator('img.saved-image').waitFor({ state: 'visible' })
  await a.page.waitForTimeout(300)
  await a.game.shot('backup-04-card')

  // Leaving before saving warns the player and lets them stay to save.
  await a.game.tap('back')
  await a.game.waitFor('leave')
  await a.game.sees(/存好了嗎/)
  await a.game.shot('backup-04b-unsaved-leave')
  await a.game.tap('cancel')
  await a.game.waitFor('save-backup')
  await a.page.locator('img.saved-image').waitFor({ state: 'visible' })

  // Pressing Escape also triggers the unsaved warning.
  await a.page.keyboard.press('Escape')
  await a.game.waitFor('leave')
  await a.game.tap('cancel')
  await a.game.waitFor('save-backup')
  step('leaving before saving asks for confirmation')

  // Saving the PNG clears the leave guard and produces a scannable backup QR.
  const [download1] = await Promise.all([a.page.waitForEvent('download'), a.game.tap('save-backup')])
  const card1Path = join(work, 'backup-1.png')
  await download1.saveAs(card1Path)
  const qr1 = await decodePngQr(card1Path)
  assert.match(qr1, new RegExp(`^${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/#backup=[0-9a-f]{32}\\.[A-Za-z0-9_-]{43}$`))
  step('generated and decoded backup card PNG')

  const savedA = await save(a.game)
  assert.equal(savedA.hasBackup, true)

  // After saving, back leaves directly without prompting.
  await a.game.tap('back')
  await a.game.waitScene('menu')
  await a.game.sees(/已備份/)
  await a.game.tap('back')
  await a.game.waitScene('town')

  // Fresh browser B restores from the backup card PNG via the Title screen.
  const b = await open(VIEWS.mobile)
  await b.game.waitScene('title')
  await b.game.tap('restore')
  await b.game.waitScene('scan')
  await b.game.shot('backup-05-restore-scan')

  await b.page.locator('input[type=file]').setInputFiles(card1Path)
  await b.game.waitFor('yes')
  await b.game.shot('backup-06-restore-confirm')
  await b.game.tap('yes')

  await b.game.waitFor('make-backup')
  await b.game.sees(/進度回來了/)
  await b.game.shot('backup-07-restore-done')
  await b.game.tap('later')
  await b.game.waitScene('town')
  await b.game.advance('menu')

  const savedB = await save(b.game)
  assert.equal(savedB.id, savedA.id)
  assert.equal(savedB.name, savedA.name)
  assert.equal(savedB.coins, savedA.coins)
  assert.deepEqual(savedB.items, savedA.items)
  assert.deepEqual(savedB.party, savedA.party)
  assert.deepEqual(savedB.monsters, savedA.monsters)
  assert.equal(savedB.hasBackup, false)
  step('browser B restored identical progress from the PNG')

  // Browser A sees the takeover banner and returns to Title on reload.
  await a.game.sees(/已在別處登入/)
  await a.game.shot('backup-08-a-replaced')
  await allowErrors(a.errors, /status of 401\b/, async () => {
    await a.page.reload()
    await a.game.waitScene('title')
    await a.game.waitFor('restore')
  })
  await a.game.shot('backup-09-a-title')
  step('browser A signed out and returned to title on reload')

  // Reusing the already-spent card is rejected.
  await a.game.tap('restore')
  await a.game.waitScene('scan')
  await allowErrors(a.errors, /status of 400\b/, async () => {
    await a.page.locator('input[type=file]').setInputFiles(card1Path)
    await a.game.tap('yes')
    await a.game.sees(/無法使用/)
  })
  await a.game.advance('back')
  await a.game.tap('back')
  await a.game.waitScene('title')
  step('reused backup card was rejected')

  // Make a fresh card on B, then restore it directly via #backup= URL in browser C.
  await b.game.tap('menu')
  await b.game.waitScene('menu')
  await b.game.tap('backup')
  await b.game.waitScene('backup')
  await b.game.tap('create-backup')
  await b.game.waitFor('save-backup')
  const [download2] = await Promise.all([b.page.waitForEvent('download'), b.game.tap('save-backup')])
  const card2Path = join(work, 'backup-2.png')
  await download2.saveAs(card2Path)
  const qr2 = await decodePngQr(card2Path)
  const hash2 = new URL(qr2).hash
  assert.ok(hash2.startsWith('#backup='))

  const c = await open(VIEWS.mobile, { query: hash2 })
  await c.game.waitFor('yes')
  assert.ok(!c.page.url().includes('#backup'), 'backup hash was stripped from the URL bar')
  await c.game.shot('backup-10-hash-restore')
  await c.game.tap('yes')
  await c.game.waitFor('make-backup')
  await c.game.tap('later')
  await c.game.waitScene('town')
  await c.game.advance('menu')

  const savedC = await save(c.game)
  assert.equal(savedC.id, savedA.id)
  assert.equal(savedC.coins, savedA.coins)
  assert.deepEqual(savedC.items, savedA.items)
  assert.deepEqual(savedC.monsters, savedA.monsters)
  await b.game.sees(/已在別處登入/)
  step('direct #backup= URL restored progress and cleared the URL hash')

  // Make card 3 on C to test unfinished restore recovery in scenarios A and B.
  await c.game.tap('menu')
  await c.game.waitScene('menu')
  await c.game.tap('backup')
  await c.game.waitScene('backup')
  await c.game.tap('create-backup')
  await c.game.waitFor('save-backup')
  const [download3] = await Promise.all([c.page.waitForEvent('download'), c.game.tap('save-backup')])
  const card3Path = join(work, 'backup-3.png')
  await download3.saveAs(card3Path)
  await c.game.tap('back')
  await c.game.waitScene('menu')
  await c.game.tap('back')
  await c.game.waitScene('town')

  // Scenario A: logged-in player A starts a restore, loses network, reloads -> Title asks instead of overwriting.
  await newPlayer(a.game, '小傑', 'fire')
  await a.game.waitScene('town')
  const localSaveA = await save(a.game)

  await a.game.tap('scan')
  await a.game.waitScene('scan')
  await allowErrors(a.errors, /ERR_FAILED|Failed to load/, async () => {
    await a.page.route('**/api/restore', (route) => route.abort('failed'))
    await a.page.locator('input[type=file]').setInputFiles(card3Path)
    await a.game.waitFor('yes')
    await a.game.sees(/小傑/)
    await a.game.tap('yes')
    await a.game.sees(/連不上伺服器/)
    await a.game.advance('back')
    await a.page.unroute('**/api/restore')
  })
  // Reload: Title asks whether to continue; declining discards pending and keeps 小傑.
  await a.page.reload()
  await a.game.waitScene('title')
  await a.game.waitFor('yes')
  await a.game.sees(/上次的還原還沒完成/)
  await a.game.shot('backup-11-pending-ask')
  await a.game.tap('cancel')
  await a.game.tap('start')
  await a.game.waitScene('town')
  assert.equal((await save(a.game)).id, localSaveA.id, 'declining pending restore keeps current save')

  // Now simulate server-applied-but-response-lost while logged in as 小傑, then reload and choose continue.
  await a.game.tap('scan')
  await a.game.waitScene('scan')
  await allowErrors(a.errors, /ERR_FAILED|Failed to load/, async () => {
    await a.page.route('**/api/restore', async (route) => {
      await route.fetch()
      await route.abort('failed')
    })
    await a.page.locator('input[type=file]').setInputFiles(card3Path)
    await a.game.waitFor('yes')
    await a.game.tap('yes')
    await a.game.sees(/連不上伺服器/)
    await a.game.advance('back')
    await a.page.unroute('**/api/restore')
  })
  await a.page.reload()
  await a.game.waitScene('title')
  await a.game.waitFor('yes')
  await a.game.sees(/上次的還原還沒完成/)
  await a.game.tap('yes')
  await a.game.waitFor('make-backup')
  await a.game.sees(/進度回來了/)
  await a.game.tap('later')
  await a.game.waitScene('town')
  assert.equal((await save(a.game)).id, savedA.id, 'continuing lost-response pending restore recovers original save')
  step('scenario A: logged-in pending restore asks on reload (decline keeps local, continue recovers lost response)')

  // Scenario B: unsigned-in player D restores with lost response, then switches to "Start" -> register() recovers account.
  await a.game.tap('menu')
  await a.game.waitScene('menu')
  await a.game.tap('backup')
  await a.game.waitScene('backup')
  await a.game.tap('create-backup')
  await a.game.waitFor('save-backup')
  const [download4] = await Promise.all([a.page.waitForEvent('download'), a.game.tap('save-backup')])
  const card4Path = join(work, 'backup-4.png')
  await download4.saveAs(card4Path)

  const d = await open(VIEWS.mobile)
  await d.game.waitScene('title')
  await d.game.tap('restore')
  await d.game.waitScene('scan')
  await allowErrors(d.errors, /ERR_FAILED|Failed to load/, async () => {
    await d.page.route('**/api/restore', async (route) => {
      await route.fetch()
      await route.abort('failed')
    })
    await d.page.locator('input[type=file]').setInputFiles(card4Path)
    await d.game.waitFor('yes')
    await d.game.tap('yes')
    await d.game.sees(/連不上伺服器/)
    await d.game.advance('back')
    await d.page.unroute('**/api/restore')
  })
  await d.game.tap('back')
  await d.game.waitScene('title')
  await newPlayer(d.game, '新角色', 'wood')
  await d.game.waitFor('make-backup')
  await d.game.sees(/進度回來了/)
  await d.game.tap('later')
  await d.game.waitScene('town')
  assert.equal((await save(d.game)).id, savedA.id, 'register() finishes lost-response pending restore instead of creating a new account')
  step('scenario B: unsigned-in Start finishes lost-response pending restore')

  assert.deepEqual(a.errors, [], 'browser A console errors')
  assert.deepEqual(b.errors, [], 'browser B console errors')
  assert.deepEqual(c.errors, [], 'browser C console errors')
  assert.deepEqual(d.errors, [], 'browser D console errors')
})
