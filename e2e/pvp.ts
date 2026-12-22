/** Two browsers, two players. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { STARTERS } from '../shared/src/index.ts'
import { enterTower, newPlayer, save } from './actions.ts'
import { Game } from './driver.ts'
import { VIEWS, type Scenario } from './harness.ts'

export type Player = Awaited<ReturnType<typeof signUp>>

/** A new player in their own browser context, standing in the lobby. */
export async function signUp(context: Scenario, name: string, view: 'mobile' | 'desktop', starter: 'fire' | 'water' | 'wood') {
  const opened = await context.open({ ...VIEWS[view], name: `pvp-${name}` })
  await opened.context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await newPlayer(opened.game, name, starter)
  await enterTower(opened.game)
  return { ...opened, name, view: { ...VIEWS[view], name: `pvp-${name}` } }
}

/** Creates a room and reads its code the way a friend would get it: from the clipboard. */
export async function createRoom(player: Player) {
  await player.game.tap('create')
  await player.game.tap('copy')
  const code = await player.game.until('the room code', async () => {
    const text = await player.page.evaluate<string>('navigator.clipboard.readText()')
    return /^[A-Z0-9]{5}$/.test(text) && text
  })
  return code
}

export async function enterCode(player: Player, code: string) {
  await player.game.tap('join')
  await player.page.locator('input[type=text]').fill(code)
  await player.game.tap('ok')
}

/** Adds a second monster, so a match has a replacement in it. */
export async function addBench(context: Scenario, player: Player) {
  const me = await save(player.game)
  const file = join(context.dataDir, `${me.id}.json`)
  const stored = JSON.parse(await readFile(file, 'utf8'))
  stored.monsters.bench = { ...stored.monsters[stored.party[0]], id: 'bench', genome: STARTERS.wood }
  stored.party.push('bench')
  await writeFile(file, JSON.stringify(stored))
}

export async function match(host: Player, guest: Player) {
  await enterCode(guest, await createRoom(host))
  await host.game.waitFor('fight')
  await guest.game.waitFor('fight')
}

/** Presses whatever moves the battle on. */
export async function act(game: Game) {
  const ids = await game.ids()
  const next = ['move-1', 'move-0', 'fight', 'member-0', 'member-1', 'member-2'].find((id) => ids.includes(id))
  if (next) await game.tap(next).catch(() => {})
}

export async function forfeit(player: Player) {
  await player.game.tap('forfeit')
  await player.game.tap('yes')
}

/** Brings a player who closed the page back, in the same browser. */
export async function reopen(context: Scenario, player: Player) {
  const page = await player.context.newPage()
  player.page = page
  player.errors.length = 0
  page.on('console', (message) => message.type() === 'error' && player.errors.push(message.text()))
  page.on('pageerror', (error) => player.errors.push(String(error)))
  await page.goto(`${context.url}/?e2e`)
  player.game = new Game(page, player.view)
  await player.game.tap('start')
  await player.game.waitScene('town')
}

export const noErrors = (...players: Array<Pick<Player, 'errors' | 'name'>>) => {
  for (const player of players) assert.deepEqual(player.errors, [], `browser console errors (${player.name})`)
}
