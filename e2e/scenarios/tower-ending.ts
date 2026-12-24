/** Signal Tower floors 4 and 5, the ending, the title it gives and what town says afterwards. */
import assert from 'node:assert/strict'
import { adventurer, approachGuard, challenge, save } from '../actions.ts'
import { scenario } from '../harness.ts'

await scenario(async (context) => {
  const { step } = context
  const { game, errors, resume, restart, setParty } = await adventurer(context)
  await resume({
    beaten: ['rookie', 'marketGuardian', 'harborGuardian', 'arcadeGuardian', 'mountainGuardian', 'tower1', 'tower2', 'tower3'],
    towerFloor: 3,
    position: { map: 'tower', x: 6, y: 11, facing: 'up' },
    world: { visited: ['town', 'market', 'harbor', 'arcade', 'mountain'], marksShown: ['market', 'harbor', 'arcade', 'mountain'], storiesSeen: ['townIntro', 'towerEnter'] },
  })
  for (let index = 3; index < 5; index++) {
    await setParty(50)
    await restart({ map: 'tower', x: 6, y: 23 - index * 4, facing: 'up' })
    await game.waitFor('scan')
    await approachGuard(game, index)
    await challenge(game, `regions2-15-floor${index + 1}`)
    if (index < 4) {
      await game.waitFor('scan')
      assert.equal((await save(game)).towerFloor, index + 1)
    }
  }
  assert.ok((await save(game)).trainersBeaten.includes('towerGuardian'), 'beat the Lord of Noise')
  await game.waitFor('skip')
  await game.shot('regions2-16-ending')
  await game.tap('skip')
  await game.sees(/雜訊終結者/)
  await game.shot('regions2-17-title')
  await game.tap('next')
  await game.waitFor('scan')

  await restart({ map: 'town', x: 13, y: 7, facing: 'up' })
  await game.waitFor('scan')
  await game.tap('a')
  await game.sees(/耳鳴/)
  await game.shot('regions2-18-town-after')
  await game.tap('cancel')
  await game.tap('menu')
  await game.sees(/紀念稱號：雜訊終結者/)
  await game.shot('regions2-19-titles')
  step('beat the Lord of Noise and watched the ending once')

  assert.deepEqual(errors, [], 'browser console errors')
})
