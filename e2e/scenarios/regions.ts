/** Multi-map regions flow: Town -> Night Market (4-sign puzzle, trainer, guardian, mark ceremony, reload, fast travel) -> Old Harbor (both tide levers, closed arcade gate, guardian, mark ceremony, cliffhanger). */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { statsOf } from '../../shared/src/index.ts'
import { fight, newPlayer, save } from '../actions.ts'
import { VIEWS, scenario } from '../harness.ts'

await scenario(async ({ dataDir, open, step }) => {
  const { game, page, errors } = await open(VIEWS.mobile)
  await newPlayer(game, '阿嵐', 'water')
  await game.waitScene('town')

  // 1. East gate in Town is blocked before beating Courier Zed.
  await game.walkTo(19, 12)
  await game.step('right')
  await game.sees(/送報生阿哲/)
  await game.advance('a')
  step('locked east exit explains requirement before beating Zed')

  // Seed save: beat rookie and boost starter to Lv.40 so trainer/guardian fights are fast and deterministic.
  const initial = await save(game)
  const file = join(dataDir, `${initial.id}.json`)
  const stored = JSON.parse(await readFile(file, 'utf8'))
  stored.trainersBeaten = ['rookie']
  const lead = stored.monsters[stored.party[0]]
  Object.assign(lead, { level: 40, hp: statsOf(lead.genome, 40).hp })
  await writeFile(file, JSON.stringify(stored))
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')

  // The grown starter brings the one-time traits explanation, then the town opening story plays; skip it in one click.
  await game.sees(/覺醒了特性/)
  await game.advance('skip')
  await game.shot('regions-01-town-story')
  await game.tap('skip')
  await game.waitFor('scan')
  step('town opening story played and skipped cleanly')

  // 2. Walk east into Night Market -> entry banner + story plays once.
  await game.walkTo(19, 12)
  await game.step('right')
  await game.step('right')
  await game.until('entered market', async () => (await game.position()).map === 'market')
  // The town visit told about traits, so the next map load tells about gear, ahead of the story.
  await game.sees(/新功能/)
  assert.deepEqual(await game.ids(), ['next'], 'the news stands alone')
  await game.shot('regions-02-market-news')
  await game.advance('skip')
  await game.sees(/你到夜市街啦/)
  await game.shot('regions-02-market-enter')
  await game.tap('skip')
  await game.waitFor('scan')

  // Walk to Night Market main street and verify wrong neon order resets, then solve Red->Pink->Blue->Gold.
  await game.walkTo(13, 7)
  await game.step('up')
  await game.tap('a')
  await game.sees(/順序不對/)
  await game.advance('a')

  for (const [tx, ty] of [[7, 7], [13, 7], [8, 18], [14, 18]] as const) {
    await game.walkTo(tx, ty)
    await game.step('up')
    await game.tap('a')
    await game.advance('a')
  }
  await game.shot('regions-03-market-solved')
  step('solved Night Market 4-sign puzzle (including wrong-order reset)')

  // 3. Challenge a Night Market trainer (market1 at 10,6) and win.
  await game.walkTo(10, 7)
  await game.step('up')
  await game.tap('a')
  await game.tap('yes')
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.shot('regions-04-market-battle')
  await fight(game, 'attack')
  assert.equal((await game.position()).map, 'market')
  step('defeated a Night Market trainer')

  // 4. Talk to & defeat Market Guardian (20,8) -> post-guardian story + Finder Mark ceremony (1/4).
  await game.walkTo(20, 9)
  await game.step('up')
  await game.tap('a')
  await game.sees(/滋滋/)
  await game.tap('yes')
  await game.waitScene('battle')
  await fight(game, 'attack')
  // Wait for Mark ceremony (`next` after story skip) — `fight()` advances through story skip and ceremony ok!
  assert.ok((await save(game)).trainersBeaten.includes('marketGuardian'))
  step('defeated Market Guardian and received Finder Mark 1/4')

  // 5. Reload and verify player remains in Night Market.
  const posBeforeReload = await game.position()
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')
  assert.deepEqual(await game.position(), posBeforeReload, 'reload stays on same map and tile')
  step('reloaded and stayed in Night Market')

  // 6. Fast travel via Night Market sign -> Town, then Town Sign -> Night Market (and verify arcade/mountain are NOT listed).
  await game.walkTo(3, 11)
  await game.step('up')
  await game.tap('a')
  await game.waitFor('travel-town')
  const marketTravelIds = await game.ids()
  assert.ok(!marketTravelIds.includes('travel-arcade') && !marketTravelIds.includes('travel-mountain'))
  await game.tap('travel-town')
  await game.until('fast travelled to town', async () => (await game.position()).map === 'town')
  await game.waitFor('scan')

  await game.walkTo(10, 14)
  await game.step('up')
  await game.tap('a')
  await game.waitFor('travel-market')
  const townTravelIds = await game.ids()
  assert.ok(!townTravelIds.includes('travel-arcade') && !townTravelIds.includes('travel-mountain'))
  await game.shot('regions-05-fast-travel')
  await game.tap('travel-market')
  await game.until('fast travelled back to market', async () => (await game.position()).map === 'market')
  await game.waitFor('scan')
  step('fast travel between Town and Night Market works without unbuilt regions')

  // 7. Walk east from Night Market into Old Harbor!
  await game.walkTo(22, 12)
  await game.step('right')
  await game.until('entered harbor', async () => (await game.position()).map === 'harbor')
  await game.waitFor('skip')
  await game.shot('regions-06-harbor-enter')
  await game.tap('skip')
  await game.waitFor('scan')

  // 8. Pull Tide Lever A (6,10) to open west sandbar (tide = 1), cross to middle pier.
  await game.walkTo(6, 11)
  await game.step('up')
  await game.tap('a')
  await game.sees(/沙洲/)
  await game.advance('a')

  // The way to Electric Arcade stays shut at (12,3).
  await game.walkTo(12, 4)
  await game.step('up')
  await game.sees(/海生清醒/)
  await game.advance('a')

  // Pull Tide Lever B (14,9) to raise east pontoon (tide = 3), screenshot bridges & lighthouse.
  await game.walkTo(14, 10)
  await game.step('up')
  await game.tap('a')
  await game.sees(/浮橋/)
  await game.advance('a')
  await game.walkTo(15, 11)
  await game.shot('regions-07-harbor-tide-open')
  step('crossed both Old Harbor tide gate states and saw the closed way to Electric Arcade')

  // 9. Cross to Lighthouse Island, defeat Harbor Guardian (20,10), watch Harbor battle + Mark ceremony (2/4) + cliffhanger!
  await game.walkTo(20, 11)
  await game.step('up')
  await game.tap('a')
  await game.sees(/海霧/)
  await game.tap('yes')
  await game.waitScene('battle')
  await game.waitFor('fight')
  await game.shot('regions-08-harbor-battle')
  // Fight manually without skipping the post-battle story/mark ceremony so we screenshot them!
  while ((await game.scene()).includes('battle')) {
    const ids = await game.ids()
    if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
    else if (ids.includes('skip')) await game.tap('skip').catch(() => {})
    else if (ids.includes('move-1')) await game.tap('move-1').catch(() => {})
    else if (ids.includes('move-0')) await game.tap('move-0').catch(() => {})
    else if (ids.includes('fight')) await game.tap('fight').catch(() => {})
    else await page.waitForTimeout(120)
  }
  await game.waitScene('town')
  // Post-harbor story plays first -> screenshot cliffhanger -> skip -> Mark ceremony (2/4) -> screenshot -> ok!
  await game.waitFor('skip')
  await game.shot('regions-09-harbor-story')
  await game.tap('skip')
  await game.waitFor('next')
  await page.waitForTimeout(450)
  await game.shot('regions-10-mark-ceremony')
  await game.tap('next')
  await game.waitFor('scan')
  assert.ok((await save(game)).trainersBeaten.includes('harborGuardian'))
  step('defeated Harbor Guardian and viewed 2/4 Finder Mark ceremony')

  // Reload in Harbor and verify persistence.
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')
  assert.equal((await game.position()).map, 'harbor', 'reload stays in Old Harbor')
  step('reloaded and stayed in Old Harbor')

  assert.deepEqual(errors, [], 'browser console errors')
})
