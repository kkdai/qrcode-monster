import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DEX_MILESTONES,
  ELEMENTS,
  FAMILIES_PER_ELEMENT,
  MAX_LEVEL,
  QUEST_ALL_CAPSULES,
  QUEST_ALL_COINS,
  QUEST_COINS,
  dailyQuests,
  dayOf,
  expToNext,
  familyGenome,
  familyKeyOf,
  statsOf,
  type BattleSource,
  type BattleView,
  type CreatePlayerResponse,
  type FamilyKey,
  type PlayerSave,
  type QuestKind,
} from '../../shared/src/index.ts'
import { startServer } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { FileStore } from '../src/store/file.ts'
import type { Store } from '../src/store/types.ts'
import { Client, testServer } from './helpers.ts'

const DAY_MS = 86_400_000

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

/** Finds a timestamp whose Asia/Taipei day gives this player all requested quest kinds. */
function timeWithQuests(playerId: string, wanted: QuestKind[], startMs = Date.UTC(2026, 4, 1, 4, 0, 0)): number {
  for (let offset = 0; offset < 500; offset++) {
    const at = startMs + offset * DAY_MS
    const kinds = dailyQuests(playerId, dayOf(at)).map((q) => q.kind)
    if (wanted.every((kind) => kinds.includes(kind))) return at
  }
  throw new Error(`could not find day with ${wanted.join(',')}`)
}

async function fight(client: Client, source: BattleSource, move: 'tackle' | 'flameStrike' | 'capsule' | 'run' = 'tackle') {
  client.send({ type: 'battle.start', source })
  let view: BattleView = (await client.next('battle.state')).view
  while (view.phase !== 'over') {
    const action =
      move === 'run'
        ? ({ type: 'run' } as const)
        : move === 'capsule'
          ? ({ type: 'capsule' } as const)
          : ({
              type: 'move',
              move: view.actions.some((a) => a.type === 'move' && a.move === move) ? move : 'tackle',
            } as const)
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })
    view = (await client.next('battle.turn')).view
  }
  return client.next('battle.end')
}

describe('daily quests on server', () => {
  it('completes scan, catch, win, trainer, levelUp (including Lv.50) and superHit with exact rewards', async () => {
    let clock = Date.UTC(2026, 4, 1, 4, 0, 0)
    server = await testServer({ now: () => clock })
    const me = await server.createPlayer('Questy', 'fire')
    const client = await server.connect(me.token)
    await client.next('ready')

    // 1) Day with [trainer, win, levelUp]: beating a trainer while levelling up completes two quests at once.
    clock = timeWithQuests(me.id, ['trainer', 'win', 'levelUp'])
    await server.edit(me.id, (save) => {
      const m = save.monsters[save.party[0]!]!
      m.level = 15
      m.exp = expToNext(15) - 1
      m.hp = statsOf(m.genome, 15).hp
    })
    const beforeCoins = (await server.store.get(me.id))!.coins
    const end1 = await fight(client, { type: 'trainer', id: 'rookie' })
    expect(end1.result).toBe('win')
    expect(end1.rewards.quests?.completed.sort()).toEqual(['levelUp', 'trainer'])
    expect(end1.rewards.quests?.allDone).toBe(false)
    expect(end1.rewards.quests?.coins).toBe(QUEST_COINS * 2)
    expect(end1.player.coins).toBe(beforeCoins + end1.rewards.coins + QUEST_COINS * 2)

    // Two more grass wins finish the 3-win quest and pay the all-clear bonus once.
    const end2 = await fight(client, { type: 'grass' })
    expect(end2.rewards.quests).toBeNull()
    const capsulesBefore = end2.player.items.capsule
    const coinsBefore = end2.player.coins
    const end3 = await fight(client, { type: 'grass' })
    expect(end3.rewards.quests).toEqual({
      completed: ['win'],
      allDone: true,
      coins: QUEST_COINS + QUEST_ALL_COINS,
      capsules: QUEST_ALL_CAPSULES,
    })
    expect(end3.player.coins).toBe(coinsBefore + end3.rewards.coins + QUEST_COINS + QUEST_ALL_COINS)
    expect(end3.player.items.capsule).toBe(capsulesBefore + QUEST_ALL_CAPSULES)

    // Another win the same day pays no duplicate quest reward.
    const end4 = await fight(client, { type: 'grass' })
    expect(end4.rewards.quests).toBeNull()

    // 2) Day with [scan, catch, superHit]: running keeps superHits & new scan, does not count as win.
    clock = timeWithQuests(me.id, ['scan', 'catch', 'superHit'], clock + DAY_MS)
    await server.edit(me.id, (save) => {
      const m = save.monsters[save.party[0]!]!
      m.level = 5
      m.hp = statsOf(m.genome, 5).hp
      save.items.capsule = 50
    })
    const wood1 = familyGenome('wood', 1)
    const wood2 = familyGenome('wood', 2)
    // Scan wood1, land a super-effective flameStrike, then run: scan=1, superHit>=1.
    client.send({ type: 'battle.start', source: { type: 'scan', genome: wood1 } })
    let view = (await client.next('battle.state')).view
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'move', move: 'flameStrike' } })
    view = (await client.next('battle.turn')).view
    if (view.phase !== 'over') {
      client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'run' } })
      await client.next('battle.turn')
    }
    const scanRunEnd = await client.next('battle.end')
    const qDefs = dailyQuests(me.id, dayOf(clock))
    const progressOf = (player: typeof scanRunEnd.player, kind: QuestKind) =>
      player.quests.progress[qDefs.findIndex((q) => q.kind === kind)]!
    expect(progressOf(scanRunEnd.player, 'scan')).toBe(1)
    expect(progressOf(scanRunEnd.player, 'superHit')).toBeGreaterThanOrEqual(1)

    // Scan wood2 and catch it: completes both scan (2/2) and catch (1/1) in one battle!
    await server.call('POST', '/api/heal', me.token)
    await server.edit(me.id, (save) => {
      const m = save.monsters[save.party[0]!]!
      m.level = 20
      m.hp = statsOf(m.genome, 20).hp
    })
    const catchEnd = await fight(client, { type: 'scan', genome: wood2 }, 'capsule')
    expect(catchEnd.result).toBe('caught')
    expect(catchEnd.rewards.quests?.completed.sort()).toEqual(['catch', 'scan'])
    expect(catchEnd.rewards.quests?.coins).toBe(QUEST_COINS * 2)

    // 3) Lv.50 monster winning satisfies the levelUp quest.
    clock = timeWithQuests(me.id, ['levelUp'], clock + DAY_MS)
    await server.edit(me.id, (save) => {
      const m = save.monsters[save.party[0]!]!
      m.level = MAX_LEVEL
      m.exp = 0
      m.hp = statsOf(m.genome, MAX_LEVEL).hp
    })
    const maxEnd = await fight(client, { type: 'grass' })
    expect(maxEnd.result).toBe('win')
    expect(maxEnd.rewards.growth.every((g) => g.to === g.from)).toBe(true)
    expect(maxEnd.rewards.quests?.completed).toContain('levelUp')
  })

  it('counts PvP wins and super-effective hits (even on forfeit/disconnect)', async () => {
    let clock = Date.UTC(2026, 4, 1, 4, 0, 0)
    server = await testServer({ now: () => clock, pvpTurnMs: 60_000, pvpDisconnectMs: 60_000 })
    const host = await server.createPlayer('Host', 'fire')
    const guest = await server.createPlayer('Guest', 'wood')
    clock = timeWithQuests(host.id, ['win', 'superHit'])

    const a = await server.connect(host.token)
    const b = await server.connect(guest.token)
    await a.next('ready')
    await b.next('ready')

    // Host hits Guest (wood) with flameStrike (super-effective) and then forfeits: superHit is preserved, win is not incremented.
    a.send({ type: 'pvp.create' })
    const { code } = await a.next('pvp.waiting')
    b.send({ type: 'pvp.join', code: code! })
    let va = (await a.next('battle.state')).view
    let vb = (await b.next('battle.state')).view
    a.send({ type: 'battle.action', battleId: va.battleId, turn: va.turn, action: { type: 'move', move: 'flameStrike' } })
    b.send({ type: 'battle.action', battleId: vb.battleId, turn: vb.turn, action: { type: 'move', move: 'tackle' } })
    va = (await a.next('battle.turn')).view
    vb = (await b.next('battle.turn')).view
    a.send({ type: 'battle.action', battleId: va.battleId, turn: va.turn, action: { type: 'forfeit' } })
    const hostLoss = await a.next('battle.end')
    await b.next('battle.end')

    const defs = dailyQuests(host.id, dayOf(clock))
    const idx = (kind: QuestKind) => defs.findIndex((q) => q.kind === kind)
    expect(hostLoss.player.quests.progress[idx('superHit')]).toBe(1)
    expect(hostLoss.player.quests.progress[idx('win')]).toBe(0)

    // Pre-advance host to 2/3 wins and 4/5 superHits, then win one PvP match with a super-effective hit.
    await server.edit(host.id, (save) => {
      save.quests.progress[idx('win')] = 2
      save.quests.progress[idx('superHit')] = 4
    })
    a.send({ type: 'pvp.create' })
    const { code: code2 } = await a.next('pvp.waiting')
    b.send({ type: 'pvp.join', code: code2! })
    va = (await a.next('battle.state')).view
    vb = (await b.next('battle.state')).view
    a.send({ type: 'battle.action', battleId: va.battleId, turn: va.turn, action: { type: 'move', move: 'flameStrike' } })
    b.send({ type: 'battle.action', battleId: vb.battleId, turn: vb.turn, action: { type: 'move', move: 'tackle' } })
    va = (await a.next('battle.turn')).view
    vb = (await b.next('battle.turn')).view
    b.send({ type: 'battle.action', battleId: vb.battleId, turn: vb.turn, action: { type: 'forfeit' } })
    const hostWin = await a.next('battle.end')
    await b.next('battle.end')
    expect(hostWin.result).toBe('win')
    expect(hostWin.rewards.quests?.completed.sort()).toEqual(['superHit', 'win'])
    expect(hostWin.rewards.quests?.coins).toBe(QUEST_COINS * 2)
  })

  it('does not duplicate levelUp or PvP win quest rewards when store.update retries change twice', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'qrm-retry-'))
    const baseStore = new FileStore(dataDir)
    let retries = 0
    // Simulates a Firestore transaction retry: runs `change` on a discarded clone before committing on the real draft.
    const retryingStore: Store = {
      create: (player) => baseStore.create(player),
      get: (id) => baseStore.get(id),
      update: (id, change) =>
        baseStore.update(id, (draft) => {
          retries += 1
          change(structuredClone(draft))
          return change(draft)
        }),
      addStats: (day, delta) => baseStore.addStats(day, delta),
      getStats: (day) => baseStore.getStats(day),
      putCard: (cardId, playerId) => baseStore.putCard(cardId, playerId),
      getCardOwner: (cardId) => baseStore.getCardOwner(cardId),
      deleteCard: (cardId) => baseStore.deleteCard(cardId),
      addReport: (report) => baseStore.addReport(report),
      listReports: () => baseStore.listReports(),
      getEvent: (id) => baseStore.getEvent(id),
      putEvent: (e) => baseStore.putEvent(e),
      listEvents: () => baseStore.listEvents(),
      addEventStats: (id, d) => baseStore.addEventStats(id, d),
      getEventStats: (id) => baseStore.getEventStats(id),
      getRoute: (id) => baseStore.getRoute(id),
      putRoute: (r) => baseStore.putRoute(r),
      listRoutes: () => baseStore.listRoutes(),
      addRouteStats: (id, d) => baseStore.addRouteStats(id, d),
      getRouteStats: (id) => baseStore.getRouteStats(id),
      getRaid: (w) => baseStore.getRaid(w),
      applyRaidBatch: (w, m, e, n) => baseStore.applyRaidBatch(w, m, e, n),
    }
    let clock = Date.UTC(2026, 4, 1, 4, 0, 0)
    const srv = await startServer(
      { ...loadConfig({}), port: 0, dataDir, seed: 1, createPerHour: 1000, pvpTurnMs: 60_000, pvpDisconnectMs: 60_000, now: () => clock },
      retryingStore,
    )
    const base = `http://localhost:${srv.port}`
    const clients: Client[] = []
    try {
      const create = async (name: string, starter: 'fire' | 'wood') => {
        const res = await fetch(`${base}/api/players`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name, starter }),
        })
        return (await res.json()) as CreatePlayerResponse
      }
      const connect = async (token: string) => {
        const client = await Client.open(`ws://localhost:${srv.port}/ws`)
        clients.push(client)
        client.send({ type: 'auth', token })
        await client.next('ready')
        return client
      }

      const p1 = await create('Mei', 'fire')
      const p2 = await create('Kai', 'wood')
      clock = timeWithQuests(p1.player.id, ['levelUp', 'win'])
      const defs = dailyQuests(p1.player.id, dayOf(clock))
      const winIdx = defs.findIndex((q) => q.kind === 'win')
      const levelIdx = defs.findIndex((q) => q.kind === 'levelUp')

      // 1) Level-up quest via PvE win under retried store.update: paid exactly once.
      await baseStore.update(p1.player.id, (save: PlayerSave) => {
        const m = save.monsters[save.party[0]!]!
        m.level = 15
        m.exp = expToNext(15) - 1
        m.hp = statsOf(m.genome, 15).hp
      })
      const c1 = await connect(p1.token)
      const c2 = await connect(p2.token)
      const coinsBeforePve = (await baseStore.get(p1.player.id))!.coins
      retries = 0
      const pveEnd = await fight(c1, { type: 'grass' })
      expect(retries).toBeGreaterThanOrEqual(1)
      expect(pveEnd.result).toBe('win')
      expect(pveEnd.rewards.quests).toEqual({ completed: ['levelUp'], allDone: false, coins: QUEST_COINS, capsules: 0 })
      expect(pveEnd.player.coins).toBe(coinsBeforePve + pveEnd.rewards.coins + QUEST_COINS)
      expect(pveEnd.player.quests.progress[levelIdx]).toBe(1)
      expect(pveEnd.player.quests.progress[winIdx]).toBe(1)

      // 2) PvP win completing the 3-win quest under retried store.update: PvP & quest coins paid once.
      await baseStore.update(p1.player.id, (save: PlayerSave) => {
        save.quests.progress[winIdx] = 2
      })
      const coinsBeforePvp = (await baseStore.get(p1.player.id))!.coins
      retries = 0
      c1.send({ type: 'pvp.create' })
      const { code } = await c1.next('pvp.waiting')
      c2.send({ type: 'pvp.join', code: code! })
      await c1.next('battle.state')
      const v2 = (await c2.next('battle.state')).view
      c2.send({ type: 'battle.action', battleId: v2.battleId, turn: v2.turn, action: { type: 'forfeit' } })
      const pvpEnd = await c1.next('battle.end')
      await c2.next('battle.end')
      expect(retries).toBeGreaterThanOrEqual(1)
      expect(pvpEnd.result).toBe('win')
      expect(pvpEnd.rewards.coins).toBe(100)
      expect(pvpEnd.rewards.quests).toEqual({ completed: ['win'], allDone: false, coins: QUEST_COINS, capsules: 0 })
      expect(pvpEnd.player.pvp.wins).toBe(1)
      expect(pvpEnd.player.daily.pvp).toBe(1)
      expect(pvpEnd.player.coins).toBe(coinsBeforePvp + 100 + QUEST_COINS)
      expect(pvpEnd.player.quests.progress[winIdx]).toBe(3)
    } finally {
      for (const client of clients) client.close()
      await srv.close().catch(() => {})
      await rm(dataDir, { recursive: true, force: true })
    }
  })
})

describe('family dex and milestones', () => {
  it('tracks families across catch, evolution and release, and claims milestones atomically once', async () => {
    server = await testServer()
    const me = await server.createPlayer('Dexter', 'fire')
    expect(me.player.families).toEqual({ 'fire-0': 1 })

    // Below 8 families: claiming fails with bad_request.
    const early = await server.call('POST', '/api/dex/claim', me.token)
    expect(early).toMatchObject({ status: 400, body: { error: 'bad_request' } })

    // Evolving starter updates fire-0 to stage 2.
    await server.edit(me.id, (save) => {
      const starter = save.monsters[save.party[0]!]!
      starter.level = 9
      starter.exp = expToNext(9) - 1
      starter.hp = statsOf(starter.genome, 9).hp
    })
    const client = await server.connect(me.token)
    await client.next('ready')
    const evolved = await fight(client, { type: 'grass' })
    expect(evolved.player.families['fire-0']).toBe(2)

    // Populate 16 families (reaches milestones 8 and 16).
    await server.edit(me.id, (save) => {
      let added = 0
      for (const element of ELEMENTS) {
        for (let i = 0; i < FAMILIES_PER_ELEMENT && added < 16; i++) {
          const key = familyKeyOf(familyGenome(element, i)) as FamilyKey
          save.families[key] ??= 1
          added = Object.keys(save.families).length
        }
      }
    })

    // Two concurrent claim requests: exactly one succeeds, paying milestones 1 + 2 once.
    const before = (await server.call('GET', '/api/me', me.token)).body.player
    const [r1, r2] = await Promise.all([
      server.call('POST', '/api/dex/claim', me.token),
      server.call('POST', '/api/dex/claim', me.token),
    ])
    const statuses = [r1.status, r2.status].sort((a, b) => a - b)
    expect(statuses).toEqual([200, 400])
    const winner = r1.status === 200 ? r1 : r2
    const loser = r1.status === 400 ? r1 : r2
    expect(loser.body.error).toBe('bad_request')

    const expectedCoins = DEX_MILESTONES[0]!.coins + DEX_MILESTONES[1]!.coins
    const expectedCapsules = DEX_MILESTONES[0]!.capsules + DEX_MILESTONES[1]!.capsules
    expect(winner.body.reward).toEqual({ claimed: 2, coins: expectedCoins, capsules: expectedCapsules })
    expect(winner.body.player.dexClaimed).toBe(2)
    expect(winner.body.player.coins).toBe(before.coins + expectedCoins)
    expect(winner.body.player.items.capsule).toBe(before.items.capsule + expectedCapsules)

    // A third claim fails.
    const again = await server.call('POST', '/api/dex/claim', me.token)
    expect(again).toMatchObject({ status: 400, body: { error: 'bad_request' } })
  })
})
