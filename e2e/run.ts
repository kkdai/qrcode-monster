/** `npm run e2e` builds the client, then this serves it from the real server and plays it. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import QRCode from 'qrcode'
import { expToNext, statsOf } from '../shared/src/index.ts'
import { SCREENSHOTS, openGame, type Game, type Viewport } from './driver.ts'

const VIEWS: Viewport[] = [
  { name: 'mobile', width: 390, height: 844, touch: true, scale: 3 },
  { name: 'desktop', width: 1280, height: 800, touch: false, scale: 1 },
]

const port = 20000 + Math.floor(Math.random() * 20000)
const work = await mkdtemp(join(tmpdir(), 'qrm-e2e-'))
const dataDir = join(work, 'data')
await rm(SCREENSHOTS, { recursive: true, force: true })
await mkdir(SCREENSHOTS, { recursive: true })

async function startServer() {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server/src/index.ts', import.meta.url))], {
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port), DATA_DIR: dataDir, FIRESTORE_DATABASE: '', RNG_SEED: '7' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise((done, fail) => {
    child.stdout.once('data', done)
    child.once('exit', (code) => fail(new Error(`server exited with ${code}`)))
  })
  return child
}

let server = await startServer()
const url = `http://localhost:${port}`
const browser = await chromium.launch()
const step = (view: Viewport, text: string) => console.log(`ok  [${view.name}] ${text}`)

/** Plays the current battle to its end and returns once the town is back. */
async function fight(game: Game, plan: 'capture' | 'attack' | 'run') {
  let turns = 0
  let outOfCapsules = false
  while ((await game.scene()).includes('battle')) {
    const ids = await game.ids()
    if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
    else if (ids.includes('capsule') && plan === 'capture') await game.tap('capsule').catch(() => {})
    else if (ids.includes('back') && !ids.includes('move-0') && !ids.includes('member-1')) {
      // The bag is open and has nothing this plan can use.
      outOfCapsules = true
      await game.tap('back').catch(() => {})
    }
    else if (ids.includes('move-0')) await game.tap(plan === 'attack' && ids.includes('move-1') ? 'move-1' : 'move-0').catch(() => {})
    else if (ids.includes('member-0') || ids.includes('member-1')) await game.tap(ids.find((id) => id.startsWith('member-'))!).catch(() => {})
    else if (ids.includes('fight')) {
      turns += 1
      if (plan === 'run' && ids.includes('run')) await game.tap('run').catch(() => {})
      else if (plan === 'capture' && turns > 1 && !outOfCapsules && ids.includes('bag')) await game.tap('bag').catch(() => {})
      else await game.tap('fight').catch(() => {})
    } else await game.page.waitForTimeout(150)
    assert.ok(turns < 60, 'battle ends')
  }
  await game.waitScene('town')
  await game.advance('scan')
}

const save = async (game: Game) =>
  game.page.evaluate(async () => {
    const storage = (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage
    const response = await fetch('/api/me', { headers: { authorization: `Bearer ${storage.getItem('qrm.token')}` } })
    return ((await response.json()) as { player: any }).player
  })

async function scanText(game: Game, text: string) {
  await game.tap('scan')
  await game.waitScene('scan')
  await game.tap('type')
  await game.page.locator('input[type=text]').fill(text)
  await game.tap('ok')
  await game.waitScene('battle')
}

async function play(view: Viewport) {
  const { context, game, errors, page } = await openGame(browser, url, view)
  const sent: string[] = []
  page.on('request', (request) => sent.push(request.url() + (request.postData() ?? '')))
  page.on('websocket', (socket) => socket.on('framesent', (frame) => sent.push(String(frame.payload))))
  await page.reload()

  await game.waitScene('title')
  await game.waitFor('start')
  await page.waitForTimeout(500)
  await game.shot('01-title')
  await game.tap('start')
  await game.waitScene('intro')
  await game.waitFor('next')
  await page.waitForTimeout(1500)
  await game.shot('02-intro')
  await game.advance('ok')
  await page.locator('input[type=text]').fill(view.touch ? '小光' : 'Robin')
  await game.shot('03-name')
  await game.tap('ok')
  await game.waitFor('starter-fire')
  await page.waitForTimeout(300)
  await game.shot('04-starter')
  await game.tap('starter-fire')
  await game.tap('yes')
  await game.waitScene('town')
  await game.waitFor('scan')
  await page.waitForTimeout(500)
  await game.shot('05-town')
  step(view, 'created a player')

  await game.walkTo(10, 14)
  await game.shot('06-town-walk')
  await game.walkTo(9, 13)
  await game.step('left')
  await game.tap('a')
  await page.waitForTimeout(900)
  await game.shot('07-dialog')
  await game.advance('scan')
  assert.equal(await page.locator('#overlay > *').count(), 0, 'no DOM left behind')
  step(view, 'walked and talked')

  // Manual entry until a capture succeeds; capsules can fail.
  let caught = false
  for (let attempt = 1; attempt <= 6 && !caught; attempt++) {
    await scanText(game, `e2e secret payload ${view.name} ${attempt}`)
    if (attempt === 1) {
      await game.waitFor('fight')
      await game.shot('08-battle')
      await game.tap('fight')
      await game.waitFor('move-0')
      await game.shot('09-moves')
      await game.tap('move-0')
      await page.waitForTimeout(750)
      await game.shot('10-attack')
      await game.waitFor('fight')
      await game.tap('bag')
      await game.waitFor('capsule')
      await game.shot('11-bag')
      await game.tap('capsule')
      await page.waitForTimeout(1300)
      await game.shot('12-capture')
    }
    await fight(game, 'capture')
    caught = (await save(game)).party.length > 1
    if (!caught && (await save(game)).items.capsule === 0) {
      // Restock the way a player would, without walking to the shop yet.
      await game.page.evaluate(async () => {
        const token = (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token')
        const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
        await fetch('/api/heal', { method: 'POST', headers })
        await fetch('/api/shop', { method: 'POST', headers, body: JSON.stringify({ item: 'capsule', qty: 2 }) })
      })
      await page.reload()
      await game.tap('start')
      await game.waitScene('town')
    }
  }
  assert.ok(caught, 'captured a monster')
  step(view, 'scanned by text, fought and captured')
  assert.ok(!sent.some((body) => body.includes('secret payload')), 'the QR text never leaves the browser')

  const image = join(work, `${view.name}.png`)
  await QRCode.toFile(image, `e2e image payload ${view.name}`, { width: 320 })
  await game.tap('scan')
  await game.waitScene('scan')
  await page.waitForTimeout(600)
  await game.shot('13-scan')
  await page.locator('input[type=file]').setInputFiles(image)
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.shot('14-battle-image')
  await fight(game, 'run')
  assert.ok(!sent.some((body) => body.includes('image payload')))
  step(view, 'scanned an uploaded image')

  await game.walkTo(9, 20)
  await game.walkTo(7, 20)
  await game.step('right')
  await game.tap('a')
  await game.tap('yes')
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.shot('15-trainer')
  await fight(game, 'attack')
  await page.waitForTimeout(400)
  await game.shot('16-after-trainer')
  step(view, 'battled a trainer')

  await game.tap('party')
  await game.waitScene('party')
  await page.waitForTimeout(400)
  await game.shot('17-party')
  await game.tap('party-1')
  await game.waitFor('rename')
  await page.waitForTimeout(300)
  await game.shot('18-detail')
  await game.tap('rename')
  await page.locator('input[type=text]').fill('Nibs')
  await game.tap('ok')
  await game.waitFor('lead')
  await game.tap('lead')
  await game.waitFor('back')
  await game.tap('back')
  await page.waitForTimeout(300)
  await game.tap('back')
  await game.waitScene('town')
  const party = await save(game)
  assert.equal(party.monsters[party.party[0]].nickname, 'Nibs')
  step(view, 'managed the party')

  await game.tap('dex')
  await game.waitScene('dex')
  await page.waitForTimeout(400)
  await game.shot('19-dex')
  await game.tap('back')
  await game.waitScene('town')

  await game.walkTo(17, 12)
  await game.step('up')
  await game.tap('a')
  await game.waitScene('shop')
  await page.waitForTimeout(300)
  const before = await save(game)
  await game.tap('buy-potion')
  await game.until('the purchase', async () => (await save(game)).items.potion === before.items.potion + 1)
  await page.waitForTimeout(400)
  await game.shot('20-shop')
  await game.tap('back')
  await game.waitScene('town')
  step(view, 'bought a potion')

  await game.walkTo(4, 12)
  await game.step('up')
  await game.tap('a')
  await game.tap('yes')
  await page.waitForTimeout(900)
  await game.shot('21-heal')
  await game.advance('scan')
  step(view, 'healed at the clinic')

  // One experience point short of the first evolution, to watch it happen.
  const me = await save(game)
  const file = join(dataDir, `${me.id}.json`)
  const stored = JSON.parse(await readFile(file, 'utf8'))
  const lead = stored.monsters[stored.party[0]]
  Object.assign(lead, { level: 9, exp: expToNext(9) - 1, hp: statsOf(lead.genome, 9).hp })
  await writeFile(file, JSON.stringify(stored))
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.walkTo(9, 20)
  await game.walkTo(7, 20)
  await game.step('right')
  await game.tap('a')
  await game.tap('yes')
  await game.waitScene('battle')
  const seen = new Set<string>()
  while ((await game.scene()).includes('battle')) {
    const ids = await game.ids()
    if (ids.includes('fight')) await game.tap('fight')
    else if (ids.includes('move-1')) {
      await game.tap('move-1')
      if (!seen.has('hit')) {
        await page.waitForTimeout(500)
        await game.shot('24-hit')
        seen.add('hit')
      }
    } else if (ids.length === 1 && ids[0] === 'next') {
      await page.waitForTimeout(900)
      const box = await game.targets()
      // The level panel's button is small; the message boxes cover the whole screen.
      const kind = box[0] && box[0].h < 100 ? 'level' : 'message'
      if (kind === 'level' && !seen.has('level')) {
        await game.shot('25-level-up')
        seen.add('level')
      }
      await game.tap('next').catch(() => {})
      if (kind === 'message' && seen.has('level') && !seen.has('evolution')) {
        // That tap dismissed "something is happening", so the animation is running now.
        await page.waitForTimeout(1500)
        await game.shot('26-evolving')
        await game.waitFor('next')
        await page.waitForTimeout(1200)
        await game.shot('27-evolved')
        seen.add('evolution')
      }
    } else await page.waitForTimeout(150)
  }
  assert.ok(seen.has('level') && seen.has('evolution'), 'level-up panel and evolution shown')
  assert.equal((await save(game)).monsters[me.party[0]].level >= 10, true)
  await game.advance('scan')
  step(view, 'levelled up and evolved')

  const expected = await save(game)
  await page.reload()
  await game.waitScene('title')
  await game.tap('lang-en')
  await page.waitForTimeout(500)
  await game.shot('22-title-continue')
  await game.tap('start')
  await game.waitScene('town')
  assert.deepEqual(await save(game), expected)
  step(view, 'reloaded and continued')

  await scanText(game, `resume ${view.name}`)
  await game.waitFor('fight')
  await page.reload()
  await game.waitScene('battle')
  await game.waitFor('fight')
  assert.equal(await game.scene(), 'battle', 'no other screen runs under the battle')
  step(view, 'resumed a battle after reload')

  // The save cannot be written when this battle ends.
  await chmod(dataDir, 0o500)
  try {
    await game.tap('run')
    await game.waitScene('town')
    await game.waitFor('next')
    await page.waitForTimeout(1500)
    await game.shot('23-save-failed')
  } finally {
    await chmod(dataDir, 0o700)
  }
  await game.advance('scan')
  step(view, 'returned to town when saving failed')

  // The server logs the forced failure; the browser console must stay clean.
  assert.deepEqual(errors, [], 'browser console errors')
  await context.close()
}

/** A looping video of a QR code, fed to Chromium as its camera. */
async function cameraFootage(text: string) {
  const [width, height] = [640, 480]
  const { modules } = QRCode.create(text)
  const cell = Math.floor(360 / modules.size)
  const [left, top] = [(width - cell * modules.size) / 2, (height - cell * modules.size) / 2]
  const luma = Buffer.alloc(width * height, 255)
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (!modules.get(y, x)) continue
      for (let row = 0; row < cell; row++) luma.fill(0, (top + y * cell + row) * width + left + x * cell, (top + y * cell + row) * width + left + (x + 1) * cell)
    }
  }
  const frame = Buffer.concat([Buffer.from('FRAME\n'), luma, Buffer.alloc((width * height) / 2, 128)])
  const path = join(work, 'camera.y4m')
  await writeFile(path, Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]))
  return path
}

async function camera(view: Viewport) {
  const footage = await cameraFootage('e2e camera payload')
  const withCamera = await chromium.launch({
    // The default headless shell leaves a transparent hole in screenshots around a playing video.
    channel: 'chromium',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${footage}`],
  })
  try {
    const { game, errors, page } = await openGame(withCamera, url, view)
    // Remember every track handed out, to check that leaving the scene stops it.
    await page.addInitScript(`
      window.tracks = []
      const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async (c) => { const s = await open(c); window.tracks.push(...s.getTracks()); return s }
    `)
    await page.reload()
    await game.waitScene('title')
    await game.tap('start')
    await game.advance('ok')
    await page.locator('input[type=text]').fill('Cam')
    await game.tap('ok')
    await game.tap('starter-water')
    await game.tap('yes')
    await game.waitScene('town')
    const live = () => page.evaluate('window.tracks.filter((t) => t.readyState === "live").length')

    await game.tap('scan')
    await game.waitScene('battle')
    assert.equal(await live(), 0, 'camera stops when a scan succeeds')
    await fight(game, 'run')
    step(view, 'scanned with the camera')

    // The same code is now on cooldown: one message, then the screen stays usable.
    await game.tap('scan')
    await game.waitFor('next')
    await page.waitForTimeout(1200)
    await game.shot('28-scan-cooldown')
    await game.tap('next')
    await game.tap('next').catch(() => {})
    await game.waitFor('back')
    await page.waitForTimeout(1500)
    assert.ok((await game.ids()).includes('back'), 'a refused code is not retried by itself')
    await game.shot('29-camera')
    await game.tap('back')
    await game.waitScene('town')
    assert.equal(await live(), 0, 'camera stops when leaving the scan screen')
    assert.equal(await page.locator('#overlay > *').count(), 0, 'no DOM left behind')

    // Restart the server in the middle of a battle.
    await scanText(game, 'restart')
    await game.waitFor('fight')
    server.kill()
    await page.waitForTimeout(700)
    await game.shot('30-disconnected')
    // Refused connections are logged by the browser itself while the server is down.
    const before = errors.length
    server = await startServer()
    await game.waitScene('town')
    await game.waitFor('next')
    await page.waitForTimeout(900)
    await game.shot('31-reconnected')
    await game.advance('scan')
    const unexpected = errors.filter((text, i) => i < before && !/WebSocket|ERR_CONNECTION/.test(text))
    assert.deepEqual(unexpected, [], 'browser console errors')
    step(view, 'survived a server restart')

    await page.goto(`${url}/gallery.html`)
    await page.locator('canvas').first().waitFor()
    assert.equal(await page.locator('figure').count(), 64)
    await page.goto(`${url}/gallery.html?view=random`)
    await page.locator('canvas').first().waitFor()
    assert.equal(await page.locator('figure').count(), 60)
    step(view, 'gallery shows every family and 60 random monsters')
  } finally {
    await withCamera.close()
  }
}

try {
  for (const view of VIEWS) await play(view)
  await camera(VIEWS[0]!)
  console.log(`e2e passed; screenshots in ${SCREENSHOTS}`)
} catch (error) {
  for (const context of browser.contexts()) {
    for (const page of context.pages()) await page.screenshot({ path: join(SCREENSHOTS, 'failure.png') })
  }
  throw error
} finally {
  await browser.close()
  server.kill()
  await rm(work, { recursive: true, force: true })
}
