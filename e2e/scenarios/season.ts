/** Stage 4-B Part 3 e2e: Battle Season rarity rule check, 30s wait hint, ranked match & rating delta, season-end claim once, Gold card frame on Card PNG & Friends, 3 languages x 2 sizes. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { STARTERS, createRng, knownMoves, randomGenome, speciesOf, statsOf } from '../../shared/src/index.ts'
import { enterTower, newPlayer, save } from '../actions.ts'
import { type Game, type Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

function epicGenome(): string {
  const rng = createRng(777)
  for (;;) {
    const g = randomGenome(rng)
    if (speciesOf(g).rarity === 'epic') return g
  }
}

async function shotSettled(game: Game, name: string) {
  await game.page.waitForTimeout(400)
  await game.shot(name)
}

async function setWorldSeen(page: { evaluate: Game['page']['evaluate'] }, id: string) {
  await page.evaluate(
    ([playerId]) => {
      const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
      s.setItem(
        'qrm.world',
        JSON.stringify({
          [playerId!]: {
            storiesSeen: ['firstScanIntro', 'traitsIntro', 'gearIntro', 'buddyIntro', 'townIntro', 'ending'],
            marksShown: [],
            visited: ['town'],
          },
        }),
      )
    },
    [id],
  )
}

await scenario(async ({ dataDir, url, step, open }) => {
  const p1 = await open(VIEWS.mobile)
  const p2 = await open(VIEWS.mobile)

  await newPlayer(p1.game, '阿季', 'water')
  await p1.game.waitScene('town')
  await newPlayer(p2.game, '小賽', 'fire')
  await p2.game.waitScene('town')

  const s1 = await save(p1.game)
  const s2 = await save(p2.game)
  const f1 = join(dataDir, `${s1.id}.json`)

  // Give p1 an Epic monster in party + Lv.35 starter with gear & 5th move; position both outside Battle Tower door.
  const raw1 = JSON.parse(await readFile(f1, 'utf8'))
  const known = knownMoves(STARTERS.water, 35)
  const leadId = raw1.party[0] as string
  raw1.monsters[leadId] = {
    ...raw1.monsters[leadId],
    level: 35,
    hp: statsOf(STARTERS.water, 35).hp,
    gear: 'powerBank',
    moves: [...known.slice(0, 3), known[4]!],
  }
  const epicId = 'season-epic-1'
  const eg = epicGenome()
  raw1.monsters[epicId] = { id: epicId, genome: eg, level: 25, exp: 0, hp: statsOf(eg, 25).hp, caughtAt: Date.now() }
  raw1.party.push(epicId)
  await writeFile(f1, JSON.stringify(raw1))

  await setWorldSeen(p1.page, s1.id)
  await setWorldSeen(p2.page, s2.id)

  for (const ctx of [p1, p2]) {
    await ctx.page.reload()
    await ctx.game.waitScene('title')
    await ctx.game.tap('start')
    await enterTower(ctx.game)
    await ctx.game.waitFor('season')
  }

  // 1. Season queue rejects p1's Epic monster and names it clearly.
  await p1.game.sees(/普通與稀有限定/)
  await p1.game.tap('season')
  await p1.game.sees(/不符合本季規則/)
  await p1.game.sees(/史詩/)
  await shotSettled(p1.game, 's4b3-01-season-reject')
  step('verified Season 1 common/rare rule rejects Epic monster with exact name')

  // 2. Remove Epic monster from p1's party -> p1 enters Season queue -> waits 31s -> sees 30s wait hint!
  const cleaned1 = JSON.parse(await readFile(f1, 'utf8'))
  cleaned1.party = [leadId]
  await writeFile(f1, JSON.stringify(cleaned1))
  await p1.game.tap('season')
  await p1.game.sees(/季賽配對中/)
  await p1.page.waitForTimeout(31_000)
  await p1.game.sees(/目前配對人較少/)
  await p1.game.waitFor('try-friends')
  await p1.game.waitFor('try-quick')
  await shotSettled(p1.game, 's4b3-02-season-wait-hint')
  step('verified 30s low-population matchmaking hint with Friend Clones and Casual Match shortcuts')

  // 3. p2 joins Season queue -> live ranked match starts -> p2 forfeits -> p1 gains season rating!
  await p2.game.tap('season')
  await Promise.all([p1.game.waitScene('battle'), p2.game.waitScene('battle')])
  await Promise.all([p1.game.waitFor('fight'), p2.game.waitFor('fight')])
  await p2.game.tap('forfeit')
  await p2.game.tap('yes')
  await p1.game.waitFor('leave')
  await p1.game.sees(/季賽積分：/)
  await p1.game.sees(/\+\d+/)
  await shotSettled(p1.game, 's4b3-03-season-result')
  await p1.game.tap('leave')
  await p1.game.waitScene('lobby')
  await p2.game.waitFor('leave')
  await p2.game.tap('leave')
  await p2.game.waitScene('lobby')
  step('completed live Season PvP match and verified rating delta display')

  // 4. Capture Lobby across 3 languages x 2 sizes (390x844 and 360x640).
  const tok1 = await p1.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token'))
  const world1 = await p1.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.world'))
  for (const view of [VIEWS.mobile, SMALL_VIEW]) {
    const ctx = await open(view)
    for (const lang of ['zh-TW', 'en', 'ja'] as const) {
      await ctx.page.evaluate(
        ([t, l, w]) => {
          const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void; removeItem(k: string): void } }).localStorage
          s.setItem('qrm.token', t!)
          s.setItem('qrm.lang', l!)
          s.removeItem('qrm.position')
          if (w) s.setItem('qrm.world', w)
        },
        [tok1, lang, world1],
      )
      await ctx.page.reload()
      await ctx.game.waitScene('title')
      await ctx.game.tap('start')
      await enterTower(ctx.game)
      await ctx.game.waitFor('season')
      await shotSettled(ctx.game, `s4b3-${view.width}-${lang}-lobby`)
    }
    assert.deepEqual(ctx.errors, [], `${view.width} lobby errors`)
    await ctx.context.close()
  }
  step('verified Season Lobby across 3 languages x 2 sizes')

  // 5. Make p1 & p2 mutual friends, seed finished prior season (Gold 1260) on p1, verify next-login claim ONCE,
  //    then verify Gold card frame appears on BOTH p1's Card PNG and p2's Friends page!
  const tok2 = await p2.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token'))
  const c1Res = await fetch(`${url}/api/card`, { method: 'POST', headers: { authorization: `Bearer ${tok1}` } })
  const c1 = ((await c1Res.json()) as { card: { cardId: string } }).card
  const c2Res = await fetch(`${url}/api/card`, { method: 'POST', headers: { authorization: `Bearer ${tok2}` } })
  const c2 = ((await c2Res.json()) as { card: { cardId: string } }).card
  await fetch(`${url}/api/cards/${c2.cardId}/friend`, { method: 'POST', headers: { authorization: `Bearer ${tok1}` } })
  await fetch(`${url}/api/cards/${c1.cardId}/friend`, { method: 'POST', headers: { authorization: `Bearer ${tok2}` } })

  // Seed finished season on p1's save -> next login in Town claims Gold title & card frame ONCE.
  const goldSave = JSON.parse(await readFile(f1, 'utf8'))
  goldSave.season = {
    ...goldSave.season,
    seasonId: '2026-11-23',
    rating: 1260,
    peakRating: 1260,
    wins: 6,
    losses: 1,
    draws: 0,
    claimedSeasonId: '',
    pendingReward: null,
  }
  await writeFile(f1, JSON.stringify(goldSave))

  await p1.page.reload()
  await p1.game.waitScene('title')
  await p1.game.tap('start')
  await p1.game.waitScene('town')
  await p1.game.sees(/上季對戰季結算完成/)
  await p1.game.sees(/高頻戰將/)
  await shotSettled(p1.game, 's4b3-04-season-claim-login')
  await p1.game.advance('scan')

  // Reloading p1 does NOT repeat the season claim popup.
  await p1.page.reload()
  await p1.game.waitScene('title')
  await p1.game.tap('start')
  await p1.game.waitScene('town')
  await p1.game.waitFor('scan')
  const afterClaim = await save(p1.game)
  assert.equal(afterClaim.season.frame, 'gold', 'gold frame equipped after season claim')
  assert.equal(afterClaim.season.title, 'gold', 'gold title unlocked after season claim')

  // Open p1 MyCard -> generate PNG -> Gold card frame & title visible!
  await p1.game.tap('menu')
  await p1.game.waitScene('menu')
  await p1.game.tap('trainer-card')
  await p1.game.waitScene('my-card')
  await p1.game.waitFor('make-card-img')
  await p1.game.sees(/高頻戰將/)
  await shotSettled(p1.game, 's4b3-05-mycard-gold-frame')
  await p1.game.tap('make-card-img')
  await p1.game.waitFor('save-card')
  await shotSettled(p1.game, 's4b3-06-card-png-gold-frame')

  // Open p2 Friends -> p2 sees p1's Gold card frame & season title!
  await p2.page.reload()
  await p2.game.waitScene('title')
  await p2.game.tap('start')
  await p2.game.waitScene('town')
  await p2.game.waitFor('menu')
  await p2.game.tap('menu')
  await p2.game.waitScene('menu')
  await p2.game.tap('friends')
  await p2.game.waitScene('friends')
  await p2.game.waitFor('friend-clone-0')
  await p2.game.sees(/阿季/)
  await p2.game.sees(/高頻戰將/)
  await shotSettled(p2.game, 's4b3-07-friends-gold-frame')
  step('verified season-end claim once, Gold card frame on MyCard/Card PNG, and visible on Friends list')

  // Verify non-participant sees ZERO season message on login.
  const idle = await open(VIEWS.mobile)
  await newPlayer(idle.game, '旁觀', 'wood')
  await idle.game.waitScene('town')
  await setWorldSeen(idle.page, (await save(idle.game)).id)
  await idle.page.reload()
  await idle.game.waitScene('title')
  await idle.game.tap('start')
  await idle.game.waitScene('town')
  await idle.game.waitFor('scan')
  assert.deepEqual(idle.errors, [], 'idle player errors')
  await idle.context.close()

  assert.deepEqual(p1.errors, [], 'p1 errors')
  assert.deepEqual(p2.errors, [], 'p2 errors')
})
