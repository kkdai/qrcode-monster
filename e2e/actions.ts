/** Things a player does, shared by the scenarios. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { TRAINERS, statsOf } from '../shared/src/index.ts'
import type { Game } from './driver.ts'
import { VIEWS, type Scenario } from './harness.ts'

/** Plays the current battle to its end and returns once the town is back. */
export async function fight(game: Game, plan: 'capture' | 'attack' | 'run') {
  let turns = 0
  let outOfCapsules = false
  while ((await game.scene()).includes('battle')) {
    const ids = await game.ids()
    if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
    else if (ids.includes('skip')) await game.tap('skip').catch(() => {})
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

export const save = async (game: Game) =>
  game.page.evaluate(async () => {
    const storage = (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage
    const response = await fetch('/api/me', { headers: { authorization: `Bearer ${storage.getItem('qrm.token')}` } })
    return ((await response.json()) as { player: any }).player
  })

export async function scanText(game: Game, text: string) {
  await game.tap('scan')
  await game.waitScene('scan')
  await game.tap('type')
  await game.page.locator('input[type=text]').fill(text)
  await game.tap('ok')
  await game.waitScene('battle')
}

/** From the title screen of a fresh browser to standing in town. */
export async function newPlayer(game: Game, name: string, starter: 'fire' | 'water' | 'wood') {
  await game.waitScene('title')
  await game.tap('start')
  await game.advance('ok')
  await game.page.locator('input[type=text]').fill(name)
  await game.tap('ok')
  await game.tap(`starter-${starter}`)
  await game.tap('yes')
  await game.until('left intro', async () => !(await game.scene()).includes('intro') || (await game.ids()).includes('make-backup'))
  if ((await game.scene()).split(',').includes('town')) {
    const first = await game.until('town ready or buddyIntro', async () => {
      const ids = await game.ids()
      if (ids.includes('scan') || ids.includes('make-backup')) return 'ready'
      if (ids.length === 1 && ids[0] === 'next') return 'intro'
      return null
    })
    if (first === 'intro') await game.advance('scan')
  }
}

/** Walks to the tower's doorman and talks, which opens the lobby. */
export async function enterTower(game: Game) {
  await game.waitScene('town')
  await game.waitFor('scan')
  await game.walkTo(9, 7)
  await game.step('up')
  await game.tap('a')
  await game.waitScene('lobby')
  await game.waitFor('create')
}

/** A new player standing in town, plus the ways to rewrite their save between visits. */
export async function adventurer({ dataDir, open }: Scenario) {
  const { game, page, errors } = await open(VIEWS.mobile)
  await newPlayer(game, '阿嵐', 'water')
  await game.waitScene('town')
  await game.waitFor('scan')
  const { id } = await save(game)
  const file = join(dataDir, `${id}.json`)

  const edit = async (change: (stored: any) => void) => {
    const stored = JSON.parse(await readFile(file, 'utf8'))
    change(stored)
    await writeFile(file, JSON.stringify(stored))
  }
  /** Reloads and presses start, optionally standing somewhere else. */
  const restart = async (position?: object) => {
    if (position) await page.evaluate((value) => localStorage.setItem('qrm.position', value), JSON.stringify(position))
    await page.reload()
    await game.tap('start')
    await game.waitScene('town')
  }

  return {
    game,
    page,
    errors,
    restart,
    /** Rewrites the save on disk. */
    edit,
    setParty: (level: number, hp?: number) =>
      edit((stored) => {
        for (const member of stored.party) {
          const monster = stored.monsters[member]
          Object.assign(monster, { level, hp: hp ?? statsOf(monster.genome, level).hp })
        }
      }),
    /** Starts from earlier progress with a full Lv.50 party, so fights do not hinge on luck. */
    async resume(from: { beaten: string[]; towerFloor?: number; position: object; world: object }) {
      await edit((stored) => {
        stored.trainersBeaten = from.beaten
        stored.towerFloor = from.towerFloor ?? 0
        stored.party = TRAINERS.towerGuardian.team.map(({ genome }, index) => {
          const id = `seed-${index}`
          stored.monsters[id] = { id, genome, level: 50, exp: 0, hp: statsOf(genome, 50).hp, caughtAt: 1 }
          return id
        })
      })
      // A seeded save has had the one-off explanations, or they would stand in front of everything.
      const world = { storiesSeen: [] as string[], ...from.world }
      world.storiesSeen = [...world.storiesSeen, 'firstScanIntro', 'traitsIntro', 'gearIntro', 'buddyIntro']
      await page.evaluate(([player, seeded]) => localStorage.setItem('qrm.world', JSON.stringify({ [player!]: JSON.parse(seeded!) })), [id, JSON.stringify(world)])
      await restart(from.position)
      await game.waitFor('scan')
    },
  }
}

/** Accepts the trainer being faced, fights with real moves and returns once the town is back. */
export async function challenge(game: Game, name: string) {
  await game.tap('a')
  await game.tap('yes')
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.shot(`${name}-battle`)
  while ((await game.scene()).includes('battle')) {
    const ids = await game.ids()
    if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
    else if (ids.includes('skip')) await game.tap('skip').catch(() => {})
    else if (ids.includes('member-1') || ids.includes('member-2')) await game.tap(ids.find((item) => item.startsWith('member-'))!).catch(() => {})
    else if (ids.includes('move-1')) await game.tap('move-1').catch(() => {})
    else if (ids.includes('move-0')) await game.tap('move-0').catch(() => {})
    else if (ids.includes('fight')) await game.tap('fight').catch(() => {})
    else await game.page.waitForTimeout(120)
  }
  await game.waitScene('town')
}

/** Beats a region guardian, skips the story and closes the Finder Mark ceremony. */
export async function beatGuardian(game: Game, guardian: string, name: string) {
  await challenge(game, name)
  assert.ok((await save(game)).trainersBeaten.includes(guardian), `beat ${guardian}`)
  await game.waitFor('skip')
  await game.tap('skip')
  await game.waitFor('next')
  await game.page.waitForTimeout(2600)
  await game.shot(`${name}-mark`)
  await game.tap('next')
  await game.waitFor('scan')
}

/** Steps up through an exit into a region for the first time and skips its story. */
export async function arriveNorth(game: Game, map: string, name: string) {
  await game.step('up')
  await game.until(`entered ${map}`, async () => (await game.position()).map === map)
  await game.waitFor('skip')
  await game.shot(name)
  await game.tap('skip')
  await game.waitFor('scan')
}

/** Faces up at whatever is above (x, y), presses A and returns once the text shows. */
export async function operateAt(game: Game, x: number, y: number, expected: RegExp) {
  await game.walkTo(x, y)
  await game.step('up')
  await game.tap('a')
  await game.sees(expected)
  await game.advance('a')
}

export async function throughTowerDoor(game: Game) {
  await game.walkTo(11, 6)
  await game.step('up')
  await game.sees(/要進訊號塔嗎/)
  await game.shot('regions2-09-tower-door')
  await game.tap('yes')
  await game.until('entered tower', async () => (await game.position()).map === 'tower')
}

/** Stands below the guard of a tower floor (0-based), facing them. */
export async function approachGuard(game: Game, index: number) {
  await game.walkTo(6, 23 - index * 4)
  await game.step('up')
}
