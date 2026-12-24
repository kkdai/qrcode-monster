/** Things a player does, shared by the scenarios. */
import assert from 'node:assert/strict'
import type { Game } from './driver.ts'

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
