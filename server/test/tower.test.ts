import { afterEach, describe, expect, it } from 'vitest'
import {
  MARK_REGIONS,
  REGIONS,
  STARTERS,
  TOWER_FLOORS,
  TRAINERS,
  expReward,
  moveOf,
  statsOf,
  withFamily,
  type BattleView,
  type PlayerSave,
  type TrainerId,
} from '../../shared/src/index.ts'
import { testServer } from './helpers.ts'

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

const STRONG_BASE = '00fe001f1f1f1f000000000000000002' + '00'.repeat(16)

function unlockTower(save: PlayerSave, level = 50) {
  save.trainersBeaten = ['rookie', ...MARK_REGIONS.map((r) => REGIONS[r].guardian)]
  const lead = save.monsters[save.party[0]!]!
  lead.level = level
  lead.hp = statsOf(lead.genome, level).hp
  const extras = [
    { id: 'ally-1', genome: withFamily(STRONG_BASE, 'water', 12) },
    { id: 'ally-2', genome: withFamily(STRONG_BASE, 'wood', 13) },
  ]
  for (const extra of extras) {
    save.monsters[extra.id] = {
      id: extra.id,
      genome: extra.genome,
      level,
      exp: 0,
      hp: statsOf(extra.genome, level).hp,
      caughtAt: 0,
    }
    if (save.party.length < 3) save.party.push(extra.id)
  }
  save.items.potionBig = 30
}

async function fightToEnd(
  client: Awaited<ReturnType<Awaited<ReturnType<typeof testServer>>['connect']>>,
  source: { type: 'trainer'; id: TrainerId } | { type: 'grass'; region?: 'market' },
  forfeitOnTurn1 = false,
) {
  client.send({ type: 'battle.start', source })
  let view: BattleView = (await client.next('battle.state')).view
  const initialView = view
  while (view.phase !== 'over') {
    const active = view.you.party[view.you.active]!
    const attacks = view.actions
      .filter((a): a is Extract<typeof a, { type: 'move' }> => a.type === 'move' && moveOf(a.move).power > 0)
      .sort((a, b) => moveOf(b.move).power - moveOf(a.move).power)
    const action = forfeitOnTurn1
      ? ({ type: 'forfeit' } as const)
      : active.hp / active.maxHp < 0.65 && view.actions.some((a) => a.type === 'potionBig')
        ? ({ type: 'potionBig' } as const)
        : (attacks[0] ?? view.actions[0]!)
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })
    view = (await client.next('battle.turn')).view
  }
  const end = await client.next('battle.end')
  return { initialView, end }
}

describe('Signal Tower gauntlet and Lord of Noise', () => {
  it('enforces 4-mark unlock, strict floor ordering, HP carry-over, 5F reset, and first-win bonus/expScale', async () => {
    server = await testServer({ wsMessagesPerSecond: 1000 })
    const me = await server.createPlayer('Mei', 'fire')
    const client = await server.connect(me.token)
    const ready = await client.next('ready')
    expect(ready.player.towerFloor).toBe(0)

    // 3 marks are not enough to enter the tower.
    await server.edit(me.id, (save) => {
      save.trainersBeaten = ['rookie', REGIONS.market.guardian, REGIONS.harbor.guardian, REGIONS.arcade.guardian]
    })
    client.send({ type: 'battle.start', source: { type: 'trainer', id: 'tower1' } })
    expect((await client.next('error')).code).toBe('region_locked')

    // All 4 marks unlock tower; skipping ahead is rejected with floor_locked.
    await server.edit(me.id, (save) => unlockTower(save, 50))
    for (const locked of ['tower2', 'tower3', 'tower4', 'towerGuardian'] as const) {
      client.send({ type: 'battle.start', source: { type: 'trainer', id: locked } })
      expect((await client.next('error')).code).toBe('floor_locked')
    }

    // Climb all 5 floors in order without healing.
    for (let floor = 0; floor < TOWER_FLOORS.length; floor++) {
      const id = TOWER_FLOORS[floor]!
      const { initialView, end } = await fightToEnd(client, { type: 'trainer', id })
      expect(end.result, `floor ${floor} (${id})`).toBe('win')
      if (id === 'towerGuardian') {
        expect(initialView.rule).toBe('noise')
        expect(initialView.ruleNext).toBe('hearth')
        expect(initialView.ruleIn).toBe(3)
        expect(end.player.towerFloor).toBe(0)
        expect(end.rewards.firstClear).toBe(true)
        expect(end.rewards.coins).toBe((20 + 5 * 50) * 3 + TRAINERS.towerGuardian.bonus)
      } else {
        expect(initialView.rule).toBeNull()
        expect(initialView.ruleNext).toBeNull()
        expect(end.player.towerFloor).toBe(floor + 1)
        // HP is not auto-healed between floors.
        const damaged = end.player.party.some((mid) => {
          const m = end.player.monsters[mid]!
          return m.hp < statsOf(m.genome, m.level).hp
        })
        expect(damaged).toBe(true)
        // Replaying the cleared floor or skipping ahead is rejected.
        client.send({ type: 'battle.start', source: { type: 'trainer', id } })
        expect((await client.next('error')).code).toBe('floor_locked')
      }
    }

    // After clearing 5F, floor resets to 0 so tower1 can be challenged again (without firstClear bonus or expScale).
    await server.edit(me.id, (save) => {
      const sweeper = save.monsters['ally-1']!
      sweeper.level = 49
      sweeper.exp = 0
      sweeper.hp = statsOf(sweeper.genome, 49).hp
      save.party = [sweeper.id]
      save.items.potionBig = 10
    })
    const rematch = await fightToEnd(client, { type: 'trainer', id: 'tower1' })
    expect(rematch.end.result).toBe('win')
    expect(rematch.end.rewards.firstClear).toBe(false)
    expect(rematch.end.player.towerFloor).toBe(1)
    const baseExp = TRAINERS.tower1.team.reduce((s, m) => s + expReward(m.genome, m.level, true), 0)
    expect(rematch.end.rewards.growth[0]!.exp).toBe(baseExp)
  })

  it('resets towerFloor on forfeit, defeat, and /api/heal, while non-tower battles leave it intact', async () => {
    server = await testServer({ wsMessagesPerSecond: 1000 })
    const me = await server.createPlayer('Lin', 'water')
    const foe = await server.createPlayer('Ren', 'fire')
    await server.edit(me.id, (save) => unlockTower(save, 50))
    const client = await server.connect(me.token)
    await client.next('ready')

    // Win 1F -> towerFloor = 1.
    expect((await fightToEnd(client, { type: 'trainer', id: 'tower1' })).end.player.towerFloor).toBe(1)

    // Non-tower battles (grass, town trainer, PvP) do not change towerFloor.
    const grass = await fightToEnd(client, { type: 'grass' })
    expect(grass.end.result).toBe('win')
    expect(grass.end.player.towerFloor).toBe(1)
    const townTrainer = await fightToEnd(client, { type: 'trainer', id: 'rookie' })
    expect(townTrainer.end.result).toBe('win')
    expect(townTrainer.end.player.towerFloor).toBe(1)

    const foeClient = await server.connect(foe.token)
    await foeClient.next('ready')
    client.send({ type: 'pvp.create' })
    const { code } = await client.next('pvp.waiting')
    foeClient.send({ type: 'pvp.join', code: code! })
    const pvpView = (await client.next('battle.state')).view
    await foeClient.next('battle.state')
    foeClient.send({ type: 'battle.action', battleId: pvpView.battleId, turn: pvpView.turn, action: { type: 'forfeit' } })
    const pvpEnd = await client.next('battle.end')
    await foeClient.next('battle.end')
    expect(pvpEnd.player.towerFloor).toBe(1)

    // Forfeit on 2F resets towerFloor to 0.
    const forfeited = await fightToEnd(client, { type: 'trainer', id: 'tower2' }, true)
    expect(forfeited.end.result).toBe('lose')
    expect(forfeited.end.player.towerFloor).toBe(0)

    // Climb to 1F again, then /api/heal resets towerFloor to 0.
    expect((await fightToEnd(client, { type: 'trainer', id: 'tower1' })).end.player.towerFloor).toBe(1)
    const healed = await server.call('POST', '/api/heal', me.token)
    expect(healed.status).toBe(200)
    expect(healed.body.player.towerFloor).toBe(0)

    // Climb to 1F, then weaken party and lose by fainting on 2F -> towerFloor resets to 0.
    expect((await fightToEnd(client, { type: 'trainer', id: 'tower1' })).end.player.towerFloor).toBe(1)
    await server.edit(me.id, (save) => {
      const lead = save.monsters[save.party[0]!]!
      lead.level = 5
      lead.hp = 1
      save.party = [lead.id]
    })
    const lost = await fightToEnd(client, { type: 'trainer', id: 'tower2' })
    expect(lost.end.result).toBe('lose')
    expect(lost.end.player.towerFloor).toBe(0)
  })

  it('does not double-advance towerFloor when store.update retries its change callback', async () => {
    let retries = 0
    server = await testServer({ wsMessagesPerSecond: 1000 }, (base) => ({
      ...base,
      get: (id) => base.get(id),
      create: (player) => base.create(player),
      addStats: (day, delta) => base.addStats(day, delta),
      getStats: (day) => base.getStats(day),
      update: (id, change) =>
        base.update(id, (draft) => {
          retries += 1
          // Simulate a transaction retry: run change on a discarded clone, then on the real draft.
          change(structuredClone(draft))
          return change(draft)
        }),
    }))
    const me = await server.createPlayer('Kai', 'fire')
    await server.edit(me.id, (save) => unlockTower(save, 50))
    const client = await server.connect(me.token)
    await client.next('ready')

    const { end } = await fightToEnd(client, { type: 'trainer', id: 'tower1' })
    expect(retries).toBeGreaterThan(0)
    expect(end.result).toBe('win')
    expect(end.player.towerFloor).toBe(1)
    expect(end.player.trainersBeaten.filter((t) => t === 'tower1')).toHaveLength(1)
  })

  it('exposes towerFloor to the client while never leaking internal fields', async () => {
    server = await testServer()
    const me = await server.createPlayer('Sora', 'wood')
    await server.call('POST', '/api/backup', me.token)
    await server.edit(me.id, (save) => {
      save.towerFloor = 3
      save.lastSeenDay = '2026-05-01'
    })

    const res = await server.call('GET', '/api/me', me.token)
    expect(res.status).toBe(200)
    expect(res.body.player.towerFloor).toBe(3)
    expect(res.body.player.hasBackup).toBe(true)
    expect('tokenHash' in res.body.player).toBe(false)
    expect('backupHash' in res.body.player).toBe(false)
    expect('lastSeenDay' in res.body.player).toBe(false)

    expect(Object.values(STARTERS)).not.toContain(TRAINERS.towerGuardian.team[0]!.genome)
  })
})
