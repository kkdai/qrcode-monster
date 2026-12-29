import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MAX_MONSTERS, SCAN_SURE_AFTER, statsOf, type BattleView, type StarterId } from '../../shared/src/index.ts'
import { testServer, type Client } from './helpers.ts'

let server: Awaited<ReturnType<typeof testServer>>
beforeEach(async () => {
  server = await testServer({ pveDisconnectMs: 150 })
})
afterEach(() => server.stop())

const LEGENDARY_GENOME = 'ff'.repeat(32)
const GENOME = 'cd'.repeat(32)

async function playing(starter: StarterId = 'fire', prepare?: Parameters<typeof server.edit>[1]) {
  const me = await server.createPlayer('Mei', starter)
  if (prepare) await server.edit(me.id, prepare)
  const client = await server.connect(me.token)
  await client.next('ready')
  return { ...me, client }
}

async function startScan(client: Client, genome = GENOME): Promise<BattleView> {
  client.send({ type: 'battle.start', source: { type: 'scan', genome } })
  return (await client.next('battle.state')).view
}

describe('catch items and scan pity (server)', () => {
  it('starts new players with 3 pebbles and 0 cookies, and sells both right away', async () => {
    const { token, player } = await playing()
    expect(player.items.pebble).toBe(3)
    expect(player.items.cookie).toBe(0)

    const p = await server.call('POST', '/api/shop', token, { item: 'pebble', qty: 2 })
    expect(p.status).toBe(200)
    expect(p.body.player.items.pebble).toBe(5)
    expect(p.body.player.coins).toBe(160)

    const c = await server.call('POST', '/api/shop', token, { item: 'cookie', qty: 1 })
    expect(c.status).toBe(200)
    expect(c.body.player.items.cookie).toBe(1)
    expect(c.body.player.coins).toBe(40)
  })

  it('blocks pebble and cookie in trainer, raid, caught QR, and storage-full battles', async () => {
    const me = await playing('fire', (save) => {
      save.items.pebble = 5
      save.items.cookie = 5
      save.scans[GENOME] = { caught: true, lastDay: '2000-01-01' }
    })

    // Trainer battle
    me.client.send({ type: 'battle.start', source: { type: 'trainer', id: 'rookie' } })
    const trainerView = (await me.client.next('battle.state')).view
    me.client.send({ type: 'battle.action', battleId: trainerView.battleId, turn: trainerView.turn, action: { type: 'pebble' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: trainerView.battleId, turn: trainerView.turn, action: { type: 'cookie' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: trainerView.battleId, turn: trainerView.turn, action: { type: 'forfeit' } })
    await me.client.next('battle.end')

    // Raid battle
    me.client.send({ type: 'battle.start', source: { type: 'raid' } })
    const raidView = (await me.client.next('battle.state')).view
    me.client.send({ type: 'battle.action', battleId: raidView.battleId, turn: raidView.turn, action: { type: 'pebble' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: raidView.battleId, turn: raidView.turn, action: { type: 'cookie' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: raidView.battleId, turn: raidView.turn, action: { type: 'forfeit' } })
    await me.client.next('battle.end')

    // Already-caught QR scan
    const caughtView = await startScan(me.client, GENOME)
    expect(caughtView.captureBlock).toBe('already_caught')
    me.client.send({ type: 'battle.action', battleId: caughtView.battleId, turn: caughtView.turn, action: { type: 'pebble' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: caughtView.battleId, turn: caughtView.turn, action: { type: 'cookie' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: caughtView.battleId, turn: caughtView.turn, action: { type: 'run' } })
    await me.client.next('battle.end')

    // Storage-full wild battle
    const full = await playing('fire', (save) => {
      save.items.pebble = 5
      save.items.cookie = 5
      const first = save.monsters[save.party[0]!]!
      for (let i = 1; i < MAX_MONSTERS; i++) save.monsters[`m${i}`] = { ...first, id: `m${i}` }
    })
    const fullView = await startScan(full.client, LEGENDARY_GENOME)
    expect(fullView.captureBlock).toBe('storage_full')
    full.client.send({ type: 'battle.action', battleId: fullView.battleId, turn: fullView.turn, action: { type: 'pebble' } })
    expect((await full.client.next('error')).code).toBe('illegal_action')
    full.client.send({ type: 'battle.action', battleId: fullView.battleId, turn: fullView.turn, action: { type: 'cookie' } })
    expect((await full.client.next('error')).code).toBe('illegal_action')
  })

  it('blocks pebble and cookie in card clone and live PvP battles', async () => {
    const me = await playing('fire', (save) => {
      save.items.pebble = 5
      save.items.cookie = 5
    })
    const foe = await playing('water')
    const cardRes = await server.call('POST', '/api/card', foe.token)

    // Card clone battle
    me.client.send({ type: 'battle.start', source: { type: 'card', cardId: cardRes.body.card.cardId } })
    const cloneView = (await me.client.next('battle.state')).view
    me.client.send({ type: 'battle.action', battleId: cloneView.battleId, turn: cloneView.turn, action: { type: 'pebble' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: cloneView.battleId, turn: cloneView.turn, action: { type: 'cookie' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: cloneView.battleId, turn: cloneView.turn, action: { type: 'forfeit' } })
    await me.client.next('battle.end')

    // Live PvP battle
    me.client.send({ type: 'pvp.create' })
    const code = (await me.client.next('pvp.waiting')).code!
    foe.client.send({ type: 'pvp.join', code })
    const pvpView = (await me.client.next('battle.state')).view
    await foe.client.next('battle.state')
    me.client.send({ type: 'battle.action', battleId: pvpView.battleId, turn: pvpView.turn, action: { type: 'pebble' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: pvpView.battleId, turn: pvpView.turn, action: { type: 'cookie' } })
    expect((await me.client.next('error')).code).toBe('illegal_action')
    me.client.send({ type: 'battle.action', battleId: pvpView.battleId, turn: pvpView.turn, action: { type: 'forfeit' } })
    await me.client.next('battle.end')
  })

  it('preserves cookie state across reconnect and persists item spend on end', async () => {
    const { client, token } = await playing('fire', (save) => {
      save.items.pebble = 3
      save.items.cookie = 2
    })
    let view = await startScan(client, GENOME)
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'cookie' } })
    view = (await client.next('battle.turn')).view
    expect(view.cookieTurns).toBe(2)
    expect(view.cookiesUsed).toBe(1)

    // Throw pebble while eating: foe stays distracted, HP drops.
    const hpBefore = view.foe.active.hp
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'pebble' } })
    view = (await client.next('battle.turn')).view
    expect(view.foe.active.hp).toBeLessThan(hpBefore)
    expect(view.cookieTurns).toBe(1)
    expect(view.cookiesUsed).toBe(1)

    // Reconnect and confirm state is intact.
    client.close()
    await client.closed
    const again = await server.connect(token)
    await again.next('ready')
    const resumed = (await again.next('battle.state')).view
    expect(resumed.cookieTurns).toBe(1)
    expect(resumed.cookiesUsed).toBe(1)
    expect(resumed.you.items.cookie).toBe(1)
    expect(resumed.you.items.pebble).toBe(2)

    // Cannot feed another cookie while eating.
    again.send({ type: 'battle.action', battleId: resumed.battleId, turn: resumed.turn, action: { type: 'cookie' } })
    expect((await again.next('error')).code).toBe('illegal_action')

    again.send({ type: 'battle.action', battleId: resumed.battleId, turn: resumed.turn, action: { type: 'run' } })
    const end = await again.next('battle.end')
    expect(end.player.items.cookie).toBe(1)
    expect(end.player.items.pebble).toBe(2)
  })

  it('tracks same-QR misses only when a capsule was thrown (max 1/battle, ignoring disconnects and grass), triggers sureCapture at 3 with a lent capsule, and resets on capture', async () => {
    const me = await playing('fire', (save) => {
      // Already past the first catch so normal capture odds and 3-miss pity apply.
      const starter = save.monsters[save.party[0]!]!
      save.monsters.caught0 = { ...starter, id: 'caught0' }
      save.items.capsule = 10
      save.scans[LEGENDARY_GENOME] = { caught: false, lastDay: '2000-01-01' }
    })

    // 1) Run WITHOUT throwing a capsule -> does NOT count as a miss.
    let view = await startScan(me.client, LEGENDARY_GENOME)
    expect(view.scanMisses).toBeUndefined()
    me.client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'run' } })
    let end = await me.client.next('battle.end')
    expect(end.player.scans[LEGENDARY_GENOME]!.misses).toBeUndefined()

    // Reset daily cooldown between days (daily cooldown itself stays enforced).
    const clearCooldown = () =>
      server.edit(me.id, (save) => {
        save.scans[LEGENDARY_GENOME]!.lastDay = '2000-01-01'
      })

    // 2) Throw capsules until one misses, then run -> counts as 1 miss (not 2 even if 2 missed).
    await clearCooldown()
    view = await startScan(me.client, LEGENDARY_GENOME)
    let missedInBattle = 0
    while (missedInBattle < 2 && view.phase === 'choose') {
      me.client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'capsule' } })
      const turn = await me.client.next('battle.turn')
      view = turn.view
      if (view.phase === 'over') break
      missedInBattle += 1
    }
    if (view.phase === 'choose') {
      me.client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'run' } })
      end = await me.client.next('battle.end')
      expect(end.player.scans[LEGENDARY_GENOME]!.misses).toBe(1)
    }

    // 3) Disconnect timeout after throwing a capsule -> battle voided, misses unchanged!
    await server.edit(me.id, (save) => {
      save.scans[LEGENDARY_GENOME] = { caught: false, lastDay: '2000-01-01', misses: 1 }
    })
    view = await startScan(me.client, LEGENDARY_GENOME)
    expect(view.scanMisses).toBe(1)
    expect(view.sureCapture).toBeUndefined()
    // Throw a capsule, then disconnect until voided.
    me.client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'capsule' } })
    const afterThrow = await me.client.next('battle.turn')
    if (afterThrow.view.phase === 'choose') {
      me.client.close()
      await new Promise((done) => setTimeout(done, 280))
      const reconnected = await server.connect(me.token)
      await reconnected.next('ready')
      const check = (await server.call('GET', '/api/me', me.token)).body.player
      expect(check.scans[LEGENDARY_GENOME]!.misses).toBe(1)

      // 4) Reach 3 misses, clear capsules to 0 -> server lends 1 capsule & guarantees capture!
      await server.edit(me.id, (save) => {
        save.items.capsule = 0
        save.items.capsulePlus = 0
        save.scans[LEGENDARY_GENOME] = { caught: false, lastDay: '2000-01-01', misses: SCAN_SURE_AFTER }
      })
      // Running without using the lent capsule returns it and keeps misses at 3.
      const sureView1 = await startScan(reconnected, LEGENDARY_GENOME)
      expect(sureView1.sureCapture).toBe(true)
      expect(sureView1.scanMisses).toBe(SCAN_SURE_AFTER)
      expect(sureView1.you.items.capsule).toBe(1)
      reconnected.send({ type: 'battle.action', battleId: sureView1.battleId, turn: sureView1.turn, action: { type: 'run' } })
      const ran = await reconnected.next('battle.end')
      expect(ran.player.items.capsule).toBe(0)
      expect(ran.player.scans[LEGENDARY_GENOME]!.misses).toBe(SCAN_SURE_AFTER)

      // Next day: throw the lent capsule -> guaranteed catch, misses resets, lent capsule not kept!
      await clearCooldown()
      const sureView2 = await startScan(reconnected, LEGENDARY_GENOME)
      expect(sureView2.sureCapture).toBe(true)
      expect(sureView2.you.items.capsule).toBe(1)
      reconnected.send({ type: 'battle.action', battleId: sureView2.battleId, turn: sureView2.turn, action: { type: 'capsule' } })
      const caught = await reconnected.next('battle.end')
      expect(caught.result).toBe('caught')
      expect(caught.player.items.capsule).toBe(0)
      expect(caught.player.scans[LEGENDARY_GENOME]!.caught).toBe(true)
      expect(caught.player.scans[LEGENDARY_GENOME]!.misses).toBeUndefined()

      // 5) Grass encounters never grant scan pity.
      reconnected.send({ type: 'battle.start', source: { type: 'grass' } })
      const grassView = (await reconnected.next('battle.state')).view
      expect(grassView.scanMisses).toBeUndefined()
      expect(grassView.sureCapture).toBeUndefined()
    }
  })

  it('counts a miss when the player throws a capsule and then knocks out the wild QR monster', async () => {
    const me = await playing('fire', (save) => {
      const lead = save.monsters[save.party[0]!]!
      lead.level = 30
      lead.hp = statsOf(lead.genome, 30).hp
      save.monsters.caught0 = { ...lead, id: 'caught0' }
      save.items.capsule = 5
      save.scans[LEGENDARY_GENOME] = { caught: false, lastDay: '2000-01-01', misses: 2 }
    })
    // Wait: legendary at Lv.28-31 with full HP has only 6% catch chance so capsule almost always misses.
    let view = await startScan(me.client, LEGENDARY_GENOME)
    expect(view.scanMisses).toBe(2)
    me.client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'capsule' } })
    const t1 = await me.client.next('battle.turn')
    view = t1.view
    if (view.phase !== 'over') {
      // Finish battle by knocking out foe or losing -> misses becomes 3!
      while (view.phase !== 'over') {
        const move = view.actions.find((a) => a.type === 'move' && a.move !== 'tackle') ?? { type: 'move', move: 'tackle' }
        me.client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: move })
        view = (await me.client.next('battle.turn')).view
      }
      const end = await me.client.next('battle.end')
      expect(end.result).not.toBe('caught')
      expect(end.player.scans[LEGENDARY_GENOME]!.misses).toBe(3)
    }
  })
})
