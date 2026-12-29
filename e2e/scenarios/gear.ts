/** Gear and move choice: intro for an old save, craft, equip, trigger in battle, remove, choose moves, release returns gear; then every new screen in three languages at both sizes. */
import assert from 'node:assert/strict'
import { MOVES, STARTERS, knownMoves, statsOf } from '../../shared/src/index.ts'
import { adventurer, enterTower, save, scanText } from '../actions.ts'
import type { Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

await scenario(async (context) => {
  const { open, step } = context
  const { game, page, errors, restart, edit } = await adventurer(context)
  const starter = (await save(game)).party[0] as string

  // A save that already holds a grown monster and some shards, as an older player would.
  await edit((stored) => {
    stored.shards = { fire: 60, water: 60, electric: 60, wood: 60 }
    stored.monsters['m-mate'] = { id: 'm-mate', genome: STARTERS.wood, level: 36, exp: 0, hp: statsOf(STARTERS.wood, 36).hp, caughtAt: 1 }
  })
  await restart()
  await game.sees(/覺醒了特性/)
  await game.advance('scan')
  await restart()
  await game.sees(/新功能/)
  await game.shot('gear-01-intro')
  await game.advance('scan')
  step('an old save is told about traits, then about gear, one per visit')

  await game.tap('party')
  await game.tap('storage-manage')
  await game.tap('craft')
  await game.waitScene('gear')
  for (const [gear, name] of [['bubbleWrap', '泡泡紙'], ['helmet', '安全帽']] as const) {
    await game.tap(`craft-${gear}`)
    await game.tap('yes')
    await game.sees(new RegExp(`做好了${name}`))
  }
  const crafted = await save(game)
  assert.deepEqual(crafted.gear, { bubbleWrap: 1, helmet: 1 })
  assert.deepEqual(crafted.shards, { fire: 50, water: 30, electric: 60, wood: 50 })
  // The about page uses this picture, so the toast has faded first.
  await page.waitForTimeout(3200)
  await game.shot('gear-02-craft')
  step('crafted two pieces from shards')

  await game.tap('back')
  await game.tap('back')
  await game.waitScene('party')
  await game.tap('party-0')
  await game.tap('tune')
  await game.tap('tune-gear')
  await game.tap('equip-bubbleWrap')
  await game.sees(/裝上了/)
  assert.equal((await save(game)).monsters[starter].gear, 'bubbleWrap')
  await game.shot('gear-03-equipped')
  await game.tap('back')
  await game.waitFor('tune')
  await game.tap('back')
  await game.waitFor('party-0')
  await game.tap('back')
  await game.waitScene('town')
  await game.advance('scan')

  await scanText(game, 'gear-trigger')
  await game.until('bubble wrap fires', async () => {
    if ((await game.texts()).some((text) => text.includes('泡泡紙'))) return true
    const ids = await game.ids()
    if (ids.includes('move-0')) await game.tap('move-0').catch(() => {})
    else if (ids.includes('fight')) await game.tap('fight').catch(() => {})
    return false
  })
  await game.shot('gear-04-battle')
  await game.tap('run')
  await game.advance('scan')
  step('the gear fired in battle')

  await game.tap('party')
  await game.tap('party-0')
  await game.tap('tune')
  await game.tap('tune-gear')
  await game.tap('remove-bubbleWrap')
  await game.sees(/放回背包/)
  assert.deepEqual((await save(game)).gear, { bubbleWrap: 1, helmet: 1 })
  await game.tap('back')
  await game.tap('back')
  await game.tap('storage-manage')

  await game.tap('storage-0')
  await game.tap('tune')
  await game.tap('tune-gear')
  await game.tap('equip-helmet')
  await game.sees(/裝上了/)
  await game.tap('back')
  const [tackle, basic, first, second, fifth] = knownMoves(STARTERS.wood, 36)
  await game.tap('tune')
  await game.tap('tune-moves')
  await game.tap(`pick-${basic}`)
  await game.tap(`pick-${fifth}`)
  await game.shot('gear-05-moves')
  await game.tap('move-save')
  await game.sees(/招式換好了/)
  await game.sees(new RegExp(MOVES[fifth!].name['zh-TW']))
  assert.deepEqual((await save(game)).monsters['m-mate'].moves, [tackle, first, second, fifth])
  step('removed gear and chose a loadout with the fifth move')

  await game.tap('release')
  await game.sees(/安全帽會放回背包/)
  await game.shot('gear-06-release')
  await game.tap('release-confirm')
  await game.sees(/已放生 1 隻/)
  const released = await save(game)
  assert.equal(released.monsters['m-mate'], undefined)
  assert.deepEqual(released.gear, { bubbleWrap: 1, helmet: 1 })
  step('releasing put the worn gear back in the bag')

  // Every new or changed screen, with a maxed and geared monster in the party.
  await edit((stored) => {
    const lead = stored.monsters[starter]
    Object.assign(lead, { level: 50, hp: statsOf(lead.genome, 50).hp, gear: 'spikyCase' })
    stored.monsters['m-look'] = { id: 'm-look', genome: STARTERS.fire, level: 36, exp: 0, hp: 1, caughtAt: 2, gear: 'sparkler' }
    stored.gear = { bubbleWrap: 1, helmet: 1 }
    stored.shards = { fire: 12, water: 3, electric: 40, wood: 0 }
  })
  const token = await page.evaluate(() => localStorage.getItem('qrm.token'))
  const world = JSON.stringify({ [released.id]: { storiesSeen: ['firstScanIntro', 'traitsIntro', 'gearIntro', 'buddyIntro'] } })
  for (const view of [VIEWS.mobile, SMALL_VIEW]) {
    for (const lang of ['zh-TW', 'en', 'ja'] as const) {
      const check = await open(view)
      const name = (screen: string) => `gear-${lang}-${screen}`
      await check.page.evaluate(
        ([token, lang, world]) => {
          localStorage.setItem('qrm.token', token!)
          localStorage.setItem('qrm.lang', lang!)
          localStorage.setItem('qrm.world', world!)
        },
        [token, lang, world],
      )
      await check.page.reload()
      await check.game.tap('start')
      await check.game.waitScene('town')

      await check.game.tap('party')
      await check.game.waitScene('party')
      await check.game.shot(name('party'))
      await check.game.tap('party-0')
      await check.game.waitFor('tune')
      await check.game.shot(name('detail'))
      await check.game.tap('tune')
      await check.game.waitFor('tune-moves')
      await check.game.shot(name('tune'))
      await check.game.tap('tune-gear')
      await check.game.waitScene('gear')
      await check.page.waitForTimeout(300)
      await check.game.shot(name('equip'))
      await check.game.tap('back')
      await check.game.waitFor('share')
      await check.game.tap('share')
      await check.game.waitFor('share-save')
      await check.game.shot(name('share'))
      await check.game.tap('back')
      await check.game.tap('back')
      await check.game.tap('storage-manage')
      await check.game.waitScene('storage')
      await check.game.shot(name('storage'))
      // By level: the maxed party lead comes first, then the Lv.36 one in storage.
      await check.game.tap('storage-1')
      await check.game.waitFor('tune')
      await check.game.shot(name('detail-lv36'))
      await check.game.tap('tune')
      await check.game.tap('tune-moves')
      await check.game.waitFor('move-save')
      await check.game.shot(name('moves'))
      await check.game.tap('cancel')
      await check.game.tap('release')
      await check.game.waitFor('release-confirm')
      await check.game.shot(name('release'))
      await check.game.tap('cancel')
      await check.game.tap('back')
      await check.game.tap('craft')
      await check.game.waitScene('gear')
      for (const page of [1, 2, 3]) {
        await check.game.waitFor('next')
        await check.page.waitForTimeout(300)
        await check.game.shot(name(`craft-${page}`))
        await check.game.tap('next')
      }
      await check.game.tap('back')
      await check.game.waitScene('storage')
      await check.game.tap('back')
      await check.game.waitScene('party')
      await check.game.tap('back')
      await enterTower(check.game)
      await check.game.shot(name('lobby'))

      assert.deepEqual(check.errors, [], `${view.width} ${lang} browser console errors`)
      await check.context.close()
    }
  }
  step('new screens fit at 390x844 and 360x640 in zh-TW, en and ja')

  assert.deepEqual(errors, [], 'browser console errors')
})
