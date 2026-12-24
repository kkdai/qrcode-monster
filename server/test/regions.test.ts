import { afterEach, describe, expect, it } from 'vitest'
import {
  MARK_REGIONS,
  RARITIES,
  REGIONS,
  TRAINERS,
  createRng,
  expReward,
  marksOf,
  speciesOf,
  statsOf,
  type BattleView,
  type RegionId,
} from '../../shared/src/index.ts'
import { planEncounter } from '../src/encounters.ts'
import { newPlayer } from '../src/game.ts'
import { testServer } from './helpers.ts'

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

describe('regions, guardians and new shop items on server', () => {
  it('blocks locked regions and tower, then unlocks regions and shop items as marks are earned', async () => {
    server = await testServer()
    const me = await server.createPlayer('Mei', 'water')
    const client = await server.connect(me.token)
    await client.next('ready')

    // Before beating rookie: market grass and market trainers are locked.
    client.send({ type: 'battle.start', source: { type: 'grass', region: 'market' } })
    expect((await client.next('error')).code).toBe('region_locked')
    client.send({ type: 'battle.start', source: { type: 'trainer', id: 'market1' } })
    expect((await client.next('error')).code).toBe('region_locked')

    // Shop refuses potionBig and capsulePlus before first mark, while tonic is allowed.
    await server.edit(me.id, (save) => {
      save.coins = 5000
    })
    expect((await server.call('POST', '/api/shop', me.token, { item: 'potionBig', qty: 1 })).body).toEqual({ error: 'item_locked' })
    expect((await server.call('POST', '/api/shop', me.token, { item: 'capsulePlus', qty: 1 })).body).toEqual({ error: 'item_locked' })
    const boughtTonic = await server.call('POST', '/api/shop', me.token, { item: 'tonic', qty: 2 })
    expect(boughtTonic.status).toBe(200)
    expect(boughtTonic.body.player.items.tonic).toBe(2)

    // Beat rookie -> market opens, harbor stays locked.
    await server.edit(me.id, (save) => {
      save.trainersBeaten.push('rookie')
      const lead = save.monsters[save.party[0]!]!
      lead.level = 45
      lead.hp = statsOf(lead.genome, 45).hp
    })
    client.send({ type: 'battle.start', source: { type: 'grass', region: 'harbor' } })
    expect((await client.next('error')).code).toBe('region_locked')

    // Challenge marketGuardian: BattleView reports rule='hearth' and ruleIn=3, and winning unlocks harbor + shop items.
    client.send({ type: 'battle.start', source: { type: 'trainer', id: 'marketGuardian' } })
    let view: BattleView = (await client.next('battle.state')).view
    expect(view.rule).toBe('hearth')
    expect(view.ruleIn).toBe(3)
    while (view.phase !== 'over') {
      const action = view.actions.find((a) => a.type === 'move' && a.move !== 'tackle') ?? view.actions[0]!
      client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })
      view = (await client.next('battle.turn')).view
    }
    const end = await client.next('battle.end')
    expect(end.result).toBe('win')
    expect(end.rewards.firstClear).toBe(true)
    expect(end.rewards.coins).toBe((20 + 5 * 22) * 3 + TRAINERS.marketGuardian.bonus)
    expect(marksOf(end.player)).toEqual(['market'])

    // Now harbor is open and potionBig + capsulePlus can be purchased.
    const bigRes = await server.call('POST', '/api/shop', me.token, { item: 'potionBig', qty: 1 })
    const plusRes = await server.call('POST', '/api/shop', me.token, { item: 'capsulePlus', qty: 1 })
    expect(bigRes.status).toBe(200)
    expect(plusRes.status).toBe(200)
    expect(plusRes.body.player.items).toMatchObject({ potionBig: 1, capsulePlus: 1 })

    // Rematching marketGuardian pays only regular trainer coins (no repeat firstClear bonus).
    client.send({ type: 'battle.start', source: { type: 'trainer', id: 'marketGuardian' } })
    view = (await client.next('battle.state')).view
    while (view.phase !== 'over') {
      const action = view.actions.find((a) => a.type === 'move' && a.move !== 'tackle') ?? view.actions[0]!
      client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })
      view = (await client.next('battle.turn')).view
    }
    const rematch = await client.next('battle.end')
    expect(rematch.rewards.firstClear).toBe(false)
    expect(rematch.rewards.coins).toBe((20 + 5 * 22) * 3)

    // With all 4 marks, Signal Tower opens (floor 1 is playable; skipping to floor 5 is floor_locked; no wild grass).
    await server.edit(me.id, (save) => {
      for (const r of MARK_REGIONS) {
        if (!save.trainersBeaten.includes(REGIONS[r].guardian)) save.trainersBeaten.push(REGIONS[r].guardian)
      }
    })
    client.send({ type: 'battle.start', source: { type: 'trainer', id: 'towerGuardian' } })
    expect((await client.next('error')).code).toBe('floor_locked')
    client.send({ type: 'battle.start', source: { type: 'grass', region: 'tower' } })
    expect((await client.next('error')).code).toBe('bad_request')
  })

  it('spawns regional wild encounters within level bounds, max rare, and ~70% main element', () => {
    const player = newPlayer({ id: 'a'.repeat(32), tokenHash: 'h', name: 'Mei', starter: 'fire', monsterId: 'm1', now: 0 })
    player.trainersBeaten = [
      'rookie',
      REGIONS.market.guardian,
      REGIONS.harbor.guardian,
      REGIONS.arcade.guardian,
    ]
    const rng = createRng(99)
    for (const regionId of MARK_REGIONS as RegionId[]) {
      const region = REGIONS[regionId]
      const [minLv, maxLv] = region.wild!
      let mainCount = 0
      const samples = 400
      for (let i = 0; i < samples; i++) {
        const encounter = planEncounter(player, { type: 'grass', region: regionId }, 0, rng)
        const foe = encounter.foe.members[0]!
        expect(foe.level).toBeGreaterThanOrEqual(minLv)
        expect(foe.level).toBeLessThanOrEqual(maxLv)
        const sp = speciesOf(foe.genome)
        expect(RARITIES.indexOf(sp.rarity)).toBeLessThanOrEqual(RARITIES.indexOf('rare'))
        if (sp.element === region.element) mainCount += 1
      }
      const ratio = mainCount / samples
      expect(ratio, `${regionId} main element ratio`).toBeGreaterThan(0.62)
      expect(ratio, `${regionId} main element ratio`).toBeLessThan(0.78)
    }
  })

  it('uses potionBig and capsulePlus over WS and persists remaining counts', async () => {
    server = await testServer()
    const me = await server.createPlayer('Lin', 'fire')
    await server.edit(me.id, (save) => {
      save.trainersBeaten.push('rookie', REGIONS.market.guardian)
      save.items.potionBig = 2
      save.items.capsulePlus = 10
      const lead = save.monsters[save.party[0]!]!
      lead.level = 15
      lead.hp = 15
    })
    const client = await server.connect(me.token)
    await client.next('ready')

    client.send({ type: 'battle.start', source: { type: 'grass', region: 'market' } })
    let view = (await client.next('battle.state')).view
    expect(view.actions).toContainEqual({ type: 'potionBig' })
    expect(view.actions).toContainEqual({ type: 'capsulePlus' })

    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'potionBig' } })
    const t1 = await client.next('battle.turn')
    expect(t1.events.some((e) => e.type === 'heal' && e.source === 'potion')).toBe(true)
    view = t1.view

    while (view.phase !== 'over') {
      const action = view.actions.some((a) => a.type === 'capsulePlus')
        ? ({ type: 'capsulePlus' } as const)
        : ({ type: 'run' } as const)
      client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })
      view = (await client.next('battle.turn')).view
    }
    const end = await client.next('battle.end')
    expect(end.player.items.potionBig).toBe(1)
    expect(end.player.items.capsulePlus).toBeLessThan(10)
  })

  it('applies regional trainer expScale on first win only, not on rematches', async () => {
    server = await testServer()
    const me = await server.createPlayer('Kai', 'wood')
    await server.edit(me.id, (save) => {
      save.trainersBeaten.push('rookie', REGIONS.market.guardian)
      const lead = save.monsters[save.party[0]!]!
      lead.level = 45
      lead.hp = statsOf(lead.genome, 45).hp
    })
    const client = await server.connect(me.token)
    await client.next('ready')

    const beatHarbor1 = async () => {
      client.send({ type: 'battle.start', source: { type: 'trainer', id: 'harbor1' } })
      let view: BattleView = (await client.next('battle.state')).view
      while (view.phase !== 'over') {
        const action = view.actions.find((a) => a.type === 'move' && a.move !== 'tackle') ?? view.actions[0]!
        client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })
        view = (await client.next('battle.turn')).view
      }
      return client.next('battle.end')
    }

    const baseTotal = TRAINERS.harbor1.team.reduce((sum, m) => sum + expReward(m.genome, m.level, true), 0)
    const scaledTotal = TRAINERS.harbor1.team.reduce(
      (sum, m) => sum + Math.floor(expReward(m.genome, m.level, true) * TRAINERS.harbor1.expScale),
      0,
    )

    const first = await beatHarbor1()
    expect(first.rewards.firstClear).toBe(true)
    expect(first.rewards.growth[0]!.exp).toBe(scaledTotal)

    const rematch = await beatHarbor1()
    expect(rematch.rewards.firstClear).toBe(false)
    expect(rematch.rewards.growth[0]!.exp).toBe(baseTotal)
  })
})
