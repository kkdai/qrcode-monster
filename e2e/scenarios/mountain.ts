/** Back Mountain: the new clinic, the moving vines, the guardian, the fourth Finder Mark and a reload. */
import assert from 'node:assert/strict'
import { adventurer, arriveNorth, beatGuardian, operateAt } from '../actions.ts'
import { scenario } from '../harness.ts'

await scenario(async (context) => {
  const { step } = context
  const { game, errors, resume, restart } = await adventurer(context)
  await resume({
    beaten: ['rookie', 'marketGuardian', 'harborGuardian', 'arcadeGuardian'],
    position: { map: 'arcade', x: 12, y: 4, facing: 'up' },
    world: { visited: ['town', 'harbor', 'arcade'], marksShown: ['market', 'harbor', 'arcade'], storiesSeen: ['townIntro', 'arcadeEnter', 'arcadeClear'] },
  })
  await arriveNorth(game, 'mountain', 'regions2-05-mountain-story')
  await game.shot('regions2-06-mountain')
  await game.walkTo(4, 23)
  await game.step('up')
  await game.tap('a')
  await game.tap('yes')
  await game.sees(/恢復|精神/)
  await game.advance('a')
  await operateAt(game, 12, 20, /第 2 種/)
  await operateAt(game, 5, 15, /第 3 種/)
  await operateAt(game, 19, 10, /第 1 種/)
  await game.shot('regions2-07-mountain-vines')
  await game.walkTo(14, 6)
  await game.step('up')
  await beatGuardian(game, 'mountainGuardian', 'regions2-08-mountain')
  step('walked the moving vines, beat the Ridge Keeper and assembled the four marks')

  await restart()
  await game.waitFor('scan')
  assert.equal((await game.position()).map, 'mountain', 'reload stays on Back Mountain')
  step('reloaded and stayed on Back Mountain')

  assert.deepEqual(errors, [], 'browser console errors')
})
