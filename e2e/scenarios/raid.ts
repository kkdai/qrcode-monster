/** Stage 4-B Part 2 e2e: Weekly Raid Titan UI, coop intro, retreat wording, large HP HUD across 3 languages x 2 sizes, restart claim-once. */
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { RAID_HP_CAP, RAID_HP_FLOOR, STARTERS, knownMoves, statsOf, weekIdOf } from '../../shared/src/index.ts'
import { encodeRaidTotals } from '../../server/src/store/types.ts'
import { newPlayer, save } from '../actions.ts'
import { type Game, type Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

/** Waits for the 160ms scene fade-in to finish so screenshots are always at full brightness. */
async function shotSettled(game: Game, name: string) {
  await game.page.waitForTimeout(400)
  await game.shot(name)
}

await scenario(async ({ dataDir, server, step, open }) => {
  const player = await open(VIEWS.mobile)
  await newPlayer(player.game, '阿雷', 'water')
  await player.game.waitScene('town')

  // Seed Lv.35 monster with Power Bank gear & 5th move loadout so we verify both are active in raid battles.
  const initSave = await save(player.game)
  const saveFile = join(dataDir, `${initSave.id}.json`)
  const stored = JSON.parse(await readFile(saveFile, 'utf8'))
  const known = knownMoves(STARTERS.water, 35)
  const mId = stored.party[0] as string
  stored.monsters[mId] = {
    ...stored.monsters[mId],
    level: 35,
    hp: statsOf(STARTERS.water, 35).hp,
    gear: 'powerBank',
    moves: [...known.slice(0, 3), known[4]!],
  }
  await writeFile(saveFile, JSON.stringify(stored))
  await player.page.evaluate(
    ([id]) => {
      const storage = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
      storage.setItem(
        'qrm.world',
        JSON.stringify({
          [id!]: {
            storiesSeen: ['firstScanIntro', 'traitsIntro', 'gearIntro', 'buddyIntro', 'townIntro', 'ending'],
            marksShown: [],
            visited: ['town'],
          },
        }),
      )
    },
    [initSave.id as string],
  )
  await player.page.reload()
  await player.game.waitScene('title')
  await player.game.tap('start')
  await player.game.waitScene('town')

  // Open Menu -> Weekly Titan and verify cooperative explanation & rules.
  await player.game.tap('menu')
  await player.game.waitScene('menu')
  await player.game.tap('raid')
  await player.game.waitScene('raid')
  await player.game.waitFor('start-raid')
  await player.game.sees(/全部玩家一起打同一隻，每週一換新/)
  await player.game.sees(/今日剩餘次數：3\/3/)
  await player.game.sees(/裝備與第五招有效/)
  await shotSettled(player.game, 's4b2-01-raid-hub')
  step('opened Weekly Titan hub with coop explanation, enlarged noise boss, and shared HP bar')

  // Start raid battle -> verify 8-round badge, retreat button (not forfeit), 5th move, retreat confirmation, and result modal.
  await player.game.tap('start-raid')
  await player.game.waitScene('battle')
  await player.game.waitFor('fight')
  await player.game.sees(/回合 1\/8/)
  await player.game.sees(/撤退/)
  await shotSettled(player.game, 's4b2-02-raid-battle')

  await player.game.tap('fight')
  await player.game.waitFor('move-3') // 4th slot holds the 5th move!
  await player.game.tap('move-3')
  await player.game.waitFor('fight')
  await player.game.tap('forfeit')
  await player.game.sees(/已造成的傷害會保留/)
  await player.game.tap('yes')
  await player.game.waitFor('leave')
  await player.game.sees(/本場造成傷害/)
  await shotSettled(player.game, 's4b2-03-raid-result')

  await player.game.tap('leave')
  await player.game.waitScene('raid')
  await player.game.waitFor('start-raid')
  await player.game.sees(/今日剩餘次數：2\/3/)
  const afterRun = await save(player.game)
  assert.ok(afterRun.raid.damage > 0, 'raid damage recorded on player save')
  step('completed raid attempt with 5th move and verified retreat wording + damage')

  // Seed max-cap 500,000 HP week to verify large HP numbers fit cleanly in both Raid Hub and Battle HUD across 3 languages x 2 sizes!
  const weekId = weekIdOf(Date.now())
  await server.stop()
  await mkdir(join(dataDir, 'raids'), { recursive: true })
  await writeFile(
    join(dataDir, 'raids', `${weekId}.json`),
    JSON.stringify({
      weekId,
      maxHp: RAID_HP_CAP,
      totalDamage: 0,
      participants: 0,
      totals: '',
      defeatedAt: null,
    }),
  )
  await server.start()

  const token = await player.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token'))
  const world = await player.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.world'))
  for (const view of [VIEWS.mobile, SMALL_VIEW]) {
    const ctx = await open(view)
    for (const lang of ['zh-TW', 'en', 'ja'] as const) {
      await ctx.page.evaluate(
        ([t, l, w]) => {
          const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
          s.setItem('qrm.token', t!)
          s.setItem('qrm.lang', l!)
          if (w) s.setItem('qrm.world', w)
        },
        [token, lang, world],
      )
      await ctx.page.reload()
      await ctx.game.waitScene('title')
      await ctx.game.tap('start')
      await ctx.game.waitScene('town')
      await ctx.game.tap('menu')
      await ctx.game.waitScene('menu')
      await ctx.game.tap('raid')
      await ctx.game.waitScene('raid')
      await ctx.game.waitFor('start-raid')
      await shotSettled(ctx.game, `s4b2-${view.width}-${lang}-raid`)
    }
    assert.deepEqual(ctx.errors, [], `${view.width} raid errors`)
    await ctx.context.close()
  }

  // Capture Battle HUD with 500000 / 500000 HP on BOTH 390x844 (zh-TW/en/ja via live battle) and 360x640!
  // Enter battle once in mobile (zh-TW), then reload same live battle across languages/sizes to inspect HUD!
  const enterCtx = await open(VIEWS.mobile)
  await enterCtx.page.evaluate(
    ([t, w]) => {
      const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
      s.setItem('qrm.token', t!)
      s.setItem('qrm.lang', 'zh-TW')
      if (w) s.setItem('qrm.world', w)
    },
    [token, world],
  )
  await enterCtx.page.reload()
  await enterCtx.game.waitScene('title')
  await enterCtx.game.tap('start')
  await enterCtx.game.waitScene('town')
  await enterCtx.game.tap('menu')
  await enterCtx.game.waitScene('menu')
  await enterCtx.game.tap('raid')
  await enterCtx.game.waitScene('raid')
  await enterCtx.game.tap('start-raid')
  await enterCtx.game.waitScene('battle')
  await enterCtx.game.waitFor('fight')
  await enterCtx.game.sees(/500000/)
  await shotSettled(enterCtx.game, 's4b2-390-zh-TW-battle-500k')
  await enterCtx.context.close()

  for (const [view, lang] of [
    [VIEWS.mobile, 'en'],
    [VIEWS.mobile, 'ja'],
    [SMALL_VIEW, 'zh-TW'],
    [SMALL_VIEW, 'en'],
    [SMALL_VIEW, 'ja'],
  ] as const) {
    const bCtx = await open(view)
    await bCtx.page.evaluate(
      ([t, l, w]) => {
        const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
        s.setItem('qrm.token', t!)
        s.setItem('qrm.lang', l!)
        if (w) s.setItem('qrm.world', w)
      },
      [token, lang, world],
    )
    await bCtx.page.reload()
    await bCtx.game.waitScene('battle')
    await bCtx.game.waitFor('fight')
    await shotSettled(bCtx.game, `s4b2-${view.width}-${lang}-battle-500k`)
    if (view === SMALL_VIEW && lang === 'ja') {
      // Retreat from the battle cleanly so player is free for the defeat auto-claim test.
      await bCtx.game.tap('forfeit')
      await bCtx.game.tap('yes')
      await bCtx.game.waitFor('leave')
    }
    assert.deepEqual(bCtx.errors, [], `${view.width} ${lang} battle errors`)
    await bCtx.context.close()
  }
  step('verified Raid hub and 500,000 HP Battle HUD across 3 languages x 2 sizes')

  // Simulate titan defeat + server restart using compact `totals` format -> player logs in, auto-claims reward ONCE in Town.
  await server.stop()
  await writeFile(
    join(dataDir, 'raids', `${weekId}.json`),
    JSON.stringify({
      weekId,
      maxHp: RAID_HP_FLOOR,
      totalDamage: RAID_HP_FLOOR,
      participants: 1,
      totals: encodeRaidTotals({ [initSave.id]: RAID_HP_FLOOR }),
      defeatedAt: Date.now(),
    }),
  )
  await server.start()

  const coinsBeforeClaim = (await save(player.game)).coins
  await player.page.reload()
  await player.game.waitScene('title')
  await player.game.tap('start')
  await player.game.waitScene('town')
  await player.game.sees(/每週巨獸已擊退/)
  await shotSettled(player.game, 's4b2-04-raid-claim-login')
  await player.game.advance('scan')
  assert.equal((await save(player.game)).coins, coinsBeforeClaim + 400, 'defeat coins granted once')

  // Reloading again does NOT re-claim or re-show the dialog.
  await player.page.reload()
  await player.game.waitScene('title')
  await player.game.tap('start')
  await player.game.waitScene('town')
  await player.game.waitFor('scan')
  assert.equal((await save(player.game)).coins, coinsBeforeClaim + 400, 'no duplicate claim on second login')
  step('verified defeat reward auto-claims once on login across server restart')

  assert.deepEqual(player.errors, [], 'player console errors')
})
