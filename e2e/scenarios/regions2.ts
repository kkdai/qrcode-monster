/** Electric Arcade, Back Mountain and the Signal Tower: mechanisms, guardians, floor order, a reset on loss and the ending. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { TRAINERS, statsOf } from '../../shared/src/index.ts'
import { newPlayer, save } from '../actions.ts'
import type { Game } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

await scenario(async ({ dataDir, open, step }) => {
  const { game, page, errors } = await open(VIEWS.mobile)
  await newPlayer(game, '阿嵐', 'water')
  await game.waitScene('town')
  await game.waitFor('scan')
  await game.walkTo(11, 6)
  await game.step('up')
  await game.sees(/缺：夜市街、舊港口、電器街、後山/)
  await game.shot('regions2-00-tower-sealed')
  await game.advance('a')
  step('the tower door stays sealed and names the missing marks')

  // Seed: two marks already earned and a full Lv.50 party, so fights do not hinge on luck.
  const { id } = await save(game)
  const file = join(dataDir, `${id}.json`)
  const stored = JSON.parse(await readFile(file, 'utf8'))
  stored.trainersBeaten = ['rookie', 'marketGuardian', 'harborGuardian']
  stored.party = TRAINERS.towerGuardian.team.map(({ genome }, index) => {
    const id = `seed-${index}`
    stored.monsters[id] = { id, genome, level: 50, exp: 0, hp: statsOf(genome, 50).hp, caughtAt: 1 }
    return id
  })
  await writeFile(file, JSON.stringify(stored))
  await page.evaluate(([player]) => {
    localStorage.setItem('qrm.position', JSON.stringify({ map: 'harbor', x: 12, y: 4, facing: 'up' }))
    const seen = ['townIntro', 'harborEnter', 'harborClear']
    localStorage.setItem('qrm.world', JSON.stringify({ [player!]: { visited: ['town', 'harbor'], marksShown: ['market', 'harbor'], storiesSeen: seen } }))
  }, [id])
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')

  const enter = async (map: string, name: string) => {
    await game.step('up')
    await game.until(`entered ${map}`, async () => (await game.position()).map === map)
    await game.waitFor('skip')
    await game.shot(name)
    await game.tap('skip')
    await game.waitFor('scan')
  }
  /** Faces up at whatever is above (x, y), presses A and returns once the text shows. */
  const work = async (x: number, y: number, expected: RegExp) => {
    await game.walkTo(x, y)
    await game.step('up')
    await game.tap('a')
    await game.sees(expected)
    await game.advance('a')
  }
  const fight = async (name: string) => {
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
  const beat = async (guardian: string, name: string) => {
    await fight(name)
    assert.ok((await save(game)).trainersBeaten.includes(guardian), `beat ${guardian}`)
    await game.waitFor('skip')
    await game.tap('skip')
    await game.waitFor('next')
    await page.waitForTimeout(2600)
    await game.shot(`${name}-mark`)
    await game.tap('next')
    await game.waitFor('scan')
  }

  await enter('arcade', 'regions2-01-arcade-story')
  await game.shot('regions2-02-arcade')
  // A wrong switch, then reset, then the two that power all three lines.
  await work(13, 18, /2 號開關/)
  await work(20, 18, /重設/)
  await work(9, 18, /1 號開關/)
  await work(17, 18, /三角、圓圈、方塊/)
  await game.shot('regions2-03-arcade-open')
  await game.walkTo(14, 6)
  await game.step('up')
  await beat('arcadeGuardian', 'regions2-04-arcade')
  step('powered the shutters, beat the Arcade Warden and earned the third mark')

  await game.walkTo(12, 4)
  await enter('mountain', 'regions2-05-mountain-story')
  await game.shot('regions2-06-mountain')
  // Heal after the last fight, at the new clinic.
  await game.walkTo(4, 23)
  await game.step('up')
  await game.tap('a')
  await game.tap('yes')
  await game.sees(/恢復|精神/)
  await game.advance('a')
  await work(12, 20, /第 2 種/)
  await work(5, 15, /第 3 種/)
  await work(19, 10, /第 1 種/)
  await game.shot('regions2-07-mountain-vines')
  await game.walkTo(14, 6)
  await game.step('up')
  await beat('mountainGuardian', 'regions2-08-mountain')
  step('walked the moving vines, beat the Ridge Keeper and assembled the four marks')

  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')
  assert.equal((await game.position()).map, 'mountain', 'reload stays on Back Mountain')
  step('reloaded and stayed on Back Mountain')

  /** Rewrites the save between visits, which is how the run stays free of luck. */
  const setParty = async (level: number, hp?: number) => {
    const current = JSON.parse(await readFile(file, 'utf8'))
    for (const member of current.party) Object.assign(current.monsters[member], { level, hp: hp ?? statsOf(current.monsters[member].genome, level).hp })
    await writeFile(file, JSON.stringify(current))
  }
  const floor = async () => (await save(game)).towerFloor ?? 0
  const restart = async (position?: object) => {
    if (position) await page.evaluate((value) => localStorage.setItem('qrm.position', value), JSON.stringify(position))
    await page.reload()
    await game.tap('start')
    await game.waitScene('town')
  }
  const enterTower = async () => {
    await game.walkTo(11, 6)
    await game.step('up')
    await game.sees(/要進訊號塔嗎/)
    await game.shot('regions2-09-tower-door')
    await game.tap('yes')
    await game.until('entered tower', async () => (await game.position()).map === 'tower')
  }
  /** Stands below the guard of a floor (0-based), facing them. */
  const approach = async (index: number) => {
    await game.walkTo(6, 23 - index * 4)
    await game.step('up')
  }

  await restart({ map: 'town', x: 11, y: 6, facing: 'up' })
  await game.waitFor('scan')
  await enterTower()
  await game.waitFor('skip')
  await game.tap('skip')
  await game.waitFor('scan')
  await game.shot('regions2-10-tower-floor1')
  await approach(1)
  await game.tap('a')
  await game.sees(/前一層/)
  await game.advance('a')
  assert.equal(await floor(), 0)

  await setParty(50)
  await restart()
  await game.waitFor('scan')
  await approach(0)
  await fight('regions2-11-tower1')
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
  await enterTower()
  await game.waitFor('scan')
  assert.equal(await floor(), 1, 'leaving keeps the floor')

  await setParty(1, 1)
  await restart()
  await game.waitFor('scan')
  await approach(1)
  await fight('regions2-13-tower-loss')
  await game.sees(/回到第 1 層/)
  await game.shot('regions2-14-tower-reset')
  await game.advance('a')
  assert.equal(await floor(), 0, 'a loss restarts the tower')
  step('the tower ran in floor order, kept progress on leaving and reset on a loss')

  for (let index = 0; index < 5; index++) {
    await setParty(50)
    await restart({ map: 'tower', x: 6, y: 23 - index * 4, facing: 'up' })
    await game.waitFor('scan')
    await approach(index)
    await fight(`regions2-15-floor${index + 1}`)
    if (index < 4) {
      await game.waitFor('scan')
      assert.equal(await floor(), index + 1)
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
