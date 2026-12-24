/** The sealed tower door, then the Electric Arcade: circuit switches, reset, guardian, the third Finder Mark and the way up. */
import assert from 'node:assert/strict'
import { adventurer, arriveNorth, beatGuardian, operateAt } from '../actions.ts'
import { scenario } from '../harness.ts'

await scenario(async (context) => {
  const { step } = context
  const { game, errors, resume } = await adventurer(context)
  await game.walkTo(11, 6)
  await game.step('up')
  await game.sees(/缺：夜市街、舊港口、電器街、後山/)
  await game.shot('regions2-00-tower-sealed')
  await game.advance('a')
  step('the tower door stays sealed and names the missing marks')

  await resume({
    beaten: ['rookie', 'marketGuardian', 'harborGuardian'],
    position: { map: 'harbor', x: 12, y: 4, facing: 'up' },
    world: { visited: ['town', 'harbor'], marksShown: ['market', 'harbor'], storiesSeen: ['townIntro', 'harborEnter', 'harborClear'] },
  })
  await arriveNorth(game, 'arcade', 'regions2-01-arcade-story')
  await game.shot('regions2-02-arcade')
  // A wrong switch, then reset, then the two that power all three lines.
  await operateAt(game, 13, 18, /2 號開關/)
  await operateAt(game, 20, 18, /重設/)
  await operateAt(game, 9, 18, /1 號開關/)
  await operateAt(game, 17, 18, /三角、圓圈、方塊/)
  await game.shot('regions2-03-arcade-open')
  await game.walkTo(14, 6)
  await game.step('up')
  await beatGuardian(game, 'arcadeGuardian', 'regions2-04-arcade')
  step('powered the shutters, beat the Arcade Warden and earned the third mark')

  // The mountain opens in the same session, without a reload.
  await game.walkTo(12, 4)
  await arriveNorth(game, 'mountain', 'regions2-05-mountain-story')

  assert.deepEqual(errors, [], 'browser console errors')
})
