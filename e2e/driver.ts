/** Drives the real game in a real browser: finds canvas buttons, then clicks or taps them. */
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from 'playwright'
import { MAPS, isTileWalkable, type MapId } from '../client/src/art/map.ts'

export const SCREENSHOTS = fileURLToPath(new URL('screenshots', import.meta.url))

/** Generous, because a loaded machine slows every animation down. */
const PATIENCE_MS = 45_000

interface Target {
  id: string
  x: number
  y: number
  w: number
  h: number
}

declare const window: { qrm: { targets(): Target[]; scene(): string; texts(): string[]; linkState(): string } }
declare const localStorage: { getItem(key: string): string | null }

export interface Viewport {
  name: string
  width: number
  height: number
  touch: boolean
  scale: number
}

export async function openGame(browser: Browser, url: string, view: Viewport, query = '') {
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
  await page.goto(`${url}/?e2e${query}`)
  return { context, page, errors, game: new Game(page, view) }
}

export class Game {
  readonly page: Page
  private readonly view: Viewport

  constructor(page: Page, view: Viewport) {
    this.page = page
    this.view = view
  }

  targets = () => this.page.evaluate(() => window.qrm?.targets() ?? [])
  scene = () => this.page.evaluate(() => window.qrm?.scene() ?? '')
  linkState = () => this.page.evaluate(() => window.qrm?.linkState() ?? '')
  ids = async () => (await this.targets()).map((target) => target.id)
  texts = () => this.page.evaluate(() => window.qrm?.texts() ?? [])
  /** Waits for wording that is on screen. */
  /** Wrapping can split a CJK phrase across lines, so the joined text counts too. */
  sees = (pattern: RegExp, ms?: number) =>
    this.until(`text ${pattern}`, async () => (await this.texts()).find((text) => pattern.test(text) || pattern.test(text.replaceAll('\n', ''))), ms)
  waitOnline = () => this.until('link online', async () => (await this.linkState()) === 'online')

  async shot(name: string) {
    // Every button on a captured screen must be finger sized, not only the ones the test presses.
    for (const { id, w, h } of await this.targets()) {
      assert.ok(w >= 44 && h >= 44, `${name}: ${id} is ${w.toFixed(0)}×${h.toFixed(0)} CSS px`)
    }
    await this.page.screenshot({ path: join(SCREENSHOTS, `${this.view.name}-${name}.png`) })
  }

  async until<T>(what: string, probe: () => Promise<T | null | undefined | false>, ms = PATIENCE_MS): Promise<T> {
    const end = Date.now() + ms
    for (;;) {
      const value = await probe()
      if (value) return value
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}; scene=${await this.scene()} targets=${await this.ids()}`)
      await this.page.waitForTimeout(60)
    }
  }

  waitScene = (key: string) => this.until(`scene ${key}`, async () => (await this.scene()).split(',').includes(key))
  waitFor = (id: string, ms?: number) => this.until(`button ${id}`, async () => (await this.targets()).find((target) => target.id === id), ms)

  private async press(x: number, y: number) {
    if (this.view.touch) await this.page.touchscreen.tap(x, y)
    else await this.page.mouse.click(x, y, { delay: 40 })
  }

  async tap(id: string) {
    await this.waitFor(id)
    // Let a fade or slide finish so the press lands on a settled button.
    await this.page.waitForTimeout(220)
    const target = await this.waitFor(id)
    assert.ok(target.w >= 44 && target.h >= 44, `${id} is ${target.w.toFixed(0)}×${target.h.toFixed(0)} CSS px`)
    await this.press(target.x + target.w / 2, target.y + target.h / 2)
  }

  /** Taps through dialogs and optional prompts until one of the wanted buttons shows. */
  async advance(...wanted: string[]) {
    return this.until(
      wanted.join(' or '),
      async () => {
        const ids = await this.ids()
        const found = wanted.find((id) => ids.includes(id))
        if (found) return found
        if (ids.length === 1 && ids[0] === 'next') await this.tap('next').catch(() => {})
        else if (ids.includes('skip')) await this.tap('skip').catch(() => {})
        return null
      },
      2 * PATIENCE_MS,
    )
  }

  position = () =>
    this.page.evaluate(() => JSON.parse(localStorage.getItem('qrm.position') ?? '{"map":"town","x":10,"y":11,"facing":"down"}') as { map?: MapId; x: number; y: number; facing: string })

  /** One tile in a direction, by d-pad on touch screens and arrow keys otherwise. */
  async step(direction: 'up' | 'down' | 'left' | 'right') {
    if (this.view.touch) await this.tap(`pad-${direction}`)
    else await this.page.keyboard.press(`Arrow${direction[0]!.toUpperCase()}${direction.slice(1)}`, { delay: 30 })
    await this.page.waitForTimeout(150)
  }

  /** Walks the shortest route over the current map, avoiding encounter tiles unless `allowEncounter` is set. */
  async walkTo(x: number, y: number) {
    const from = await this.position()
    // Gates and vines follow whatever the game has saved.
    const state = await this.page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('qrm.world') ?? '{}'))[0] as Record<string, never> | undefined)
    const map = MAPS[from.map ?? 'town'] ?? MAPS.town
    const open = (cx: number, cy: number) =>
      isTileWalkable(map, cx, cy, state ?? {}) &&
      map.grid[cy]?.[cx] !== map.encounterTile &&
      ((cx === x && cy === y) || !map.exits.some((exit) => exit.x === cx && exit.y === cy))
    const steps = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]] as const
    const queue: Array<{ x: number; y: number; path: Array<'up' | 'down' | 'left' | 'right'> }> = [{ x: from.x, y: from.y, path: [] }]
    const seen = new Set([`${from.x},${from.y}`])
    while (queue.length) {
      const at = queue.shift()!
      if (at.x === x && at.y === y) {
        let [px, py] = [from.x, from.y]
        for (const direction of at.path) {
          const [, dx, dy] = steps.find(([name]) => name === direction)!
          ;[px, py] = [px + dx, py + dy]
          await this.step(direction)
          await this.until(`arrival at ${px},${py}`, async () => {
            const now = await this.position()
            return now.x === px && now.y === py
          }, 15000)
        }
        const now = await this.position()
        assert.deepEqual([now.x, now.y], [x, y], 'walked to the destination')
        return
      }
      for (const [direction, dx, dy] of steps) {
        const [nx, ny] = [at.x + dx, at.y + dy]
        if (seen.has(`${nx},${ny}`) || !open(nx, ny)) continue
        seen.add(`${nx},${ny}`)
        queue.push({ x: nx, y: ny, path: [...at.path, direction] })
      }
    }
    throw new Error(`no route to ${x},${y}`)
  }
}
