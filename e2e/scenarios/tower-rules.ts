/** Signal Tower rules: floor order, progress kept across reloads and leaving, and a reset on loss. */
import assert from 'node:assert/strict'
import { adventurer, approachGuard, challenge, save, throughTowerDoor } from '../actions.ts'
import { scenario } from '../harness.ts'

await scenario(async (context) => {
  const { step } = context
  const { game, errors, resume, restart, setParty } = await adventurer(context)
  const floor = async () => (await save(game)).towerFloor ?? 0
  await resume({
    beaten: ['rookie', 'marketGuardian', 'harborGuardian', 'arcadeGuardian', 'mountainGuardian'],
    position: { map: 'town', x: 11, y: 6, facing: 'up' },
    world: { visited: ['town', 'market', 'harbor', 'arcade', 'mountain'], marksShown: ['market', 'harbor', 'arcade', 'mountain'], storiesSeen: ['townIntro'] },
  })
  await throughTowerDoor(game)
  await game.waitFor('skip')
  await game.tap('skip')
  await game.waitFor('scan')
  await game.shot('regions2-10-tower-floor1')
  await approachGuard(game, 1)
  await game.tap('a')
  await game.sees(/前一層/)
  await game.advance('a')
  assert.equal(await floor(), 0)

  await approachGuard(game, 0)
  await challenge(game, 'regions2-11-tower1')
  await game.waitFor('scan')
  assert.equal(await floor(), 1, 'floor 1 cleared')

  await restart()
  await game.waitFor('scan')
  assert.equal(await floor(), 1, 'the floor survives a reload')
  await game.shot('regions2-12-tower-floor2')
  await game.walkTo(6, 23)
  await game.step('down')
  await game.sees(/進度會保留/)
  await game.advance('a')
  await game.until('left tower', async () => (await game.position()).map === 'town')
  await game.waitFor('scan')
  await throughTowerDoor(game)
  await game.waitFor('scan')
  assert.equal(await floor(), 1, 'leaving keeps the floor')

  await setParty(1, 1)
  await restart()
  await game.waitFor('scan')
  await approachGuard(game, 1)
  await challenge(game, 'regions2-13-tower-loss')
  await game.sees(/回到第 1 層/)
  await game.shot('regions2-14-tower-reset')
  await game.advance('a')
  assert.equal(await floor(), 0, 'a loss restarts the tower')
  step('the tower ran in floor order, kept progress on leaving and reset on a loss')

  assert.deepEqual(errors, [], 'browser console errors')
})
