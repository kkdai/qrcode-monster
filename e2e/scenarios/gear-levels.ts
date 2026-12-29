/** Reaching Lv.35 leads to choosing moves, a reload mid-battle keeps them, and Lv.50 earns the title. */
import assert from 'node:assert/strict'
import { MOVES, STARTERS, expToNext, knownMoves, statsOf } from '../../shared/src/index.ts'
import { adventurer, enterTower, save } from '../actions.ts'
import type { Game } from '../driver.ts'
import { scenario } from '../harness.ts'

await scenario(async (context) => {
  const { step } = context
  const { game, page, errors, restart, edit } = await adventurer(context)
  const starter = (await save(game)).party[0] as string
  const [, basic, , , fifth] = knownMoves(STARTERS.water, 35)
  const fifthName = MOVES[fifth!].name['zh-TW']

  /** One experience point short of the next level. */
  const nearly = async (level: number) => {
    await edit((stored) => {
      Object.assign(stored.monsters[starter], { level, exp: expToNext(level) - 1, hp: statsOf(STARTERS.water, level).hp })
    })
    await page.evaluate(([player]) => localStorage.setItem('qrm.world', JSON.stringify({ [player!]: { storiesSeen: ['firstScanIntro', 'traitsIntro', 'gearIntro', 'buddyIntro'] } })), [(await save(game)).id])
    await restart()
    // Beating a trainer the first time unlocks a town story.
    await game.advance('scan')
  }
  const startTrainer = async (game: Game) => {
    await game.walkTo(7, 20)
    await game.step('right')
    await game.tap('a')
    await game.tap('yes')
    await game.waitScene('battle')
  }
  /** Plays on until `stop` says so, dismissing whatever is in the way. */
  const playUntil = (what: string, stop: (ids: string[], texts: string) => boolean) =>
    game.until(what, async () => {
      const ids = await game.ids()
      if (stop(ids, (await game.texts()).join('').replaceAll('\n', ''))) return true
      if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
      else if (ids.includes('skip')) await game.tap('skip').catch(() => {})
      // Tackle is always brought, so it is the one move sure to do damage.
      else if (ids.includes('move-0')) await game.tap('move-0').catch(() => {})
      else if (ids.includes('fight')) await game.tap('fight').catch(() => {})
      return false
    }, 120_000)

  await nearly(34)
  await startTrainer(game)
  await playUntil('the fifth move offer', (ids) => ids.includes('fifth-now'))
  await game.shot('gear-07-fifth-ask')
  await game.tap('fifth-now')
  await game.tap(`pick-${basic}`)
  await game.tap(`pick-${fifth}`)
  await game.tap('move-save')
  await playUntil('town', (ids) => ids.includes('scan'))
  assert.ok((await save(game)).monsters[starter].moves.includes(fifth))
  step('Lv.35 led straight to choosing moves')

  await nearly(49)
  await startTrainer(game)
  await game.tap('fight')
  await game.sees(new RegExp(fifthName))
  await page.reload()
  await game.waitScene('battle')
  await game.tap('fight')
  await game.sees(new RegExp(fifthName))
  await game.shot('gear-08-reconnect-moves')
  await game.tap('back')
  step('the chosen moves survived a reload mid-battle')

  await playUntil('the mastery moment', (ids, texts) => ids.includes('next') && texts.includes('拿到稱號「滿格大師」'))
  await game.page.waitForTimeout(1500)
  await game.shot('gear-09-mastery')
  await playUntil('town', (ids) => ids.includes('scan'))
  assert.equal((await save(game)).monsters[starter].level, 50)
  await game.tap('party')
  await game.tap('party-0')
  await game.sees(/★ 滿格大師/)
  await game.shot('gear-10-maxed')
  step('Lv.50 earned the title')

  await game.tap('back')
  await game.tap('back')
  await enterTower(game)
  await game.sees(/裝備和第五招無效/)
  await game.shot('gear-11-lobby')

  assert.deepEqual(errors, [], 'browser console errors')
})
