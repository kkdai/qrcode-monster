/** Scanning with a camera, a server restart mid-battle, and the art gallery. */
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import QRCode from 'qrcode'
import { TOTAL_EVENT_FAMILIES, TOTAL_FAMILIES } from '../../shared/src/index.ts'
import { fight, scanText } from '../actions.ts'
import { LAUNCH_ARGS, VIEWS, scenario } from '../harness.ts'

/** A looping video of a QR code, fed to Chromium as its camera. */
async function cameraFootage(work: string, text: string) {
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

await scenario(async ({ url, step, work, server, open }) => {
  const footage = await cameraFootage(work, 'e2e camera payload')
  const withCamera = await chromium.launch({
    // The default headless shell leaves a transparent hole in screenshots around a playing video.
    channel: 'chromium',
    args: [...LAUNCH_ARGS, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${footage}`],
  })
  try {
    const { game, errors, page } = await open(VIEWS.mobile, { browser: withCamera })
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
    await game.advance('scan')
    const live = () => page.evaluate('window.tracks.filter((t) => t.readyState === "live").length')

    await game.tap('scan')
    await game.waitScene('battle')
    assert.equal(await live(), 0, 'camera stops when a scan succeeds')
    // Capture the first monster so normal same-QR daily cooldown applies on the next scan.
    await fight(game, 'capture')
    step('scanned with the camera')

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
    await server.stop()
    await game.sees(/重新連線/)
    await game.shot('30-disconnected')
    // Refused connections are logged by the browser itself while the server is down.
    const before = errors.length
    await server.start()
    await game.waitOnline()
    await game.waitScene('town')
    await game.waitFor('next')
    await page.waitForTimeout(900)
    await game.shot('31-reconnected')
    await game.advance('scan')
    const unexpected = errors.filter((text, i) => i < before && !/WebSocket|ERR_CONNECTION/.test(text))
    assert.deepEqual(unexpected, [], 'browser console errors')
    step('survived a server restart')

    await page.goto(`${url}/gallery.html`)
    await page.locator('canvas').first().waitFor()
    // Two of every family, the event ones included.
    assert.equal(await page.locator('figure').count(), 2 * (TOTAL_FAMILIES + TOTAL_EVENT_FAMILIES))
    await page.goto(`${url}/gallery.html?view=random`)
    await page.locator('canvas').first().waitFor()
    assert.equal(await page.locator('figure').count(), 60)
    step('gallery shows every family and 60 random monsters')
  } finally {
    await withCamera.close()
  }
})
