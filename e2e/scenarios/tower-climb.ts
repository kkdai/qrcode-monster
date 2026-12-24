/** Signal Tower floors 1 to 3, each a real fight that moves the floor on. tower-ending finishes the climb. */
import assert from 'node:assert/strict'
import { adventurer, approachGuard, challenge, save } from '../actions.ts'
import { scenario } from '../harness.ts'

await scenario(async (context) => {
  const { step } = context
  const { game, errors, resume, restart, setParty } = await adventurer(context)
  await resume({
    beaten: ['rookie', 'marketGuardian', 'harborGuardian', 'arcadeGuardian', 'mountainGuardian', 'tower1'],
    position: { map: 'tower', x: 6, y: 23, facing: 'up' },
    world: { visited: ['town', 'market', 'harbor', 'arcade', 'mountain'], marksShown: ['market', 'harbor', 'arcade', 'mountain'], storiesSeen: ['townIntro', 'towerEnter'] },
  })
  for (let index = 0; index < 3; index++) {
    await setParty(50)
    await restart({ map: 'tower', x: 6, y: 23 - index * 4, facing: 'up' })
    await game.waitFor('scan')
    await approachGuard(game, index)
    await challenge(game, `regions2-15-floor${index + 1}`)
    await game.waitFor('scan')
    assert.equal((await save(game)).towerFloor, index + 1)
  }
  step('cleared tower floors 1 to 3 in order')

  assert.deepEqual(errors, [], 'browser console errors')
})
