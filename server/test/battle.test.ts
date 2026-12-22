import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MAX_MONSTERS, STARTERS, expToNext, statsOf, type BattleView, type StarterId } from '../../shared/src/index.ts'
import { testServer, type Client } from './helpers.ts'

let server: Awaited<ReturnType<typeof testServer>>
beforeEach(async () => {
  server = await testServer({ pveDisconnectMs: 150 })
})
afterEach(() => server.stop())

const GENOME = 'ab'.repeat(32)

async function playing(starter: StarterId = 'fire', prepare?: Parameters<typeof server.edit>[1]) {
  const me = await server.createPlayer('Ash', starter)
  if (prepare) await server.edit(me.id, prepare)
  const client = await server.connect(me.token)
  await client.next('ready')
  return { ...me, client }
}

async function encounter(client: Client, genome = GENOME): Promise<BattleView> {
  client.send({ type: 'battle.start', source: { type: 'scan', genome } })
  return (await client.next('battle.state')).view
}

/** Level 30 against a level 2 foe: one hit wins and no roll matters. */
const overpowered = (save: any) => {
  const monster = save.monsters[save.party[0]]
  monster.level = 30
  monster.hp = statsOf(monster.genome, 30).hp
}

/** Attacks until the fight ends. `action` is the last message sent, for resending. */
async function winAgainstGrass(client: Client) {
  client.send({ type: 'battle.start', source: { type: 'grass' } })
  let { view } = await client.next('battle.state')
  for (;;) {
    const action = { type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'move', move: 'tackle' } } as const
    client.send(action)
    view = (await client.next('battle.turn')).view
    if (view.phase === 'over') return { action, end: await client.next('battle.end') }
  }
}

describe('PvE', () => {
  it('rejects a resent turn and pays the reward once', async () => {
    const { client, token } = await playing('fire', overpowered)
    const { action, end } = await winAgainstGrass(client)
    client.send(action)
    client.send(action)
    expect((await client.next('error')).code).toBe('not_in_battle')
    expect((await client.next('error')).code).toBe('not_in_battle')
    const { body } = await server.call('GET', '/api/me', token)
    expect(end.result).toBe('win')
    expect(body.player.coins).toBe(200 + end.rewards.coins)
    expect(client.log.filter((message) => message.type === 'battle.end')).toHaveLength(1)
  })

  it('rejects a turn number that has already resolved', async () => {
    const { client } = await playing()
    const view = await encounter(client)
    const action = { type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'move', move: 'tackle' } } as const
    client.send(action)
    const { view: next } = await client.next('battle.turn')
    client.send(action)
    expect((await client.next('error')).code).toBe('stale_turn')
    expect(next.turn).toBe(view.turn + 1)
  })

  it('ignores actions from a player who is not in the battle', async () => {
    const { client } = await playing()
    const view = await encounter(client)
    const intruder = await playing()
    intruder.client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'run' } })
    expect((await intruder.client.next('error')).code).toBe('not_in_battle')
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'move', move: 'tackle' } })
    expect((await client.next('battle.turn')).view.turn).toBe(view.turn + 1)
  })

  it('refuses a second battle and town changes while one is running', async () => {
    const { client, token, player } = await playing()
    await encounter(client)
    client.send({ type: 'battle.start', source: { type: 'grass' } })
    expect((await client.next('error')).code).toBe('busy')
    const attempts = await Promise.all([
      server.call('POST', '/api/party', token, { ids: player.party }),
      server.call('POST', '/api/shop', token, { item: 'potion', qty: 1 }),
      server.call('POST', '/api/heal', token),
      server.call('POST', `/api/monsters/${player.party[0]}/release`, token),
    ])
    expect(attempts.map((attempt) => [attempt.status, attempt.body.error])).toEqual(Array(4).fill([409, 'in_battle']))
  })

  it('writes nothing until the battle ends', async () => {
    const { client, token, player } = await playing()
    const view = await encounter(client)
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'move', move: 'tackle' } })
    await client.next('battle.turn')
    expect((await server.call('GET', '/api/me', token)).body.player).toEqual(player)
  })

  it('resumes after a reconnect', async () => {
    const { client, token } = await playing()
    const view = await encounter(client)
    client.close()
    await client.closed
    const again = await server.connect(token)
    expect((await again.next('ready')).battleId).toBe(view.battleId)
    expect((await again.next('battle.state')).view.turn).toBe(view.turn)
    await new Promise((done) => setTimeout(done, 250))
    again.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'run' } })
    expect((await again.next('battle.end')).result).toBe('run')
  })

  it('voids the battle when the player stays away too long', async () => {
    const { client, token, player } = await playing()
    await encounter(client)
    client.close()
    await new Promise((done) => setTimeout(done, 300))
    const again = await server.connect(token)
    expect((await again.next('ready')).battleId).toBeNull()
    expect((await server.call('GET', '/api/me', token)).body.player).toEqual(player)
    await encounter(again)
  })

  it('captures a weakened wild monster into the party, once per QR per day', async () => {
    const { client, token } = await playing('fire', (save) => {
      save.items.capsule = 50
    })
    let view = await encounter(client)
    let end
    while (!end) {
      client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'capsule' } })
      const turn = await client.next('battle.turn')
      view = turn.view
      if (view.phase === 'over') end = await client.next('battle.end')
    }
    expect(end.result).toBe('caught')
    const { player } = end
    expect(player.party).toHaveLength(2)
    expect(player.monsters[end.rewards.caught!]!.genome).toBe(GENOME)
    expect(player.scans[GENOME]!.caught).toBe(true)
    expect(player.items.capsule).toBeLessThan(50)
    client.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME } })
    expect((await client.next('error')).code).toBe('scan_cooldown')

    await server.edit(player.id, (save) => {
      save.scans[GENOME]!.lastDay = '2000-01-01'
    })
    expect((await encounter(client)).captureBlock).toBe('already_caught')
    expect((await server.call('GET', '/api/me', token)).body.player.daily.scans).toBe(1)
  })

  it('refuses a capsule when storage is full, without using one up', async () => {
    const { client } = await playing('fire', (save) => {
      const first = save.monsters[save.party[0]!]!
      for (let i = 1; i < MAX_MONSTERS; i++) save.monsters[`m${i}`] = { ...first, id: `m${i}` }
    })
    const view = await encounter(client)
    expect(view.captureBlock).toBe('storage_full')
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'capsule' } })
    expect((await client.next('error')).code).toBe('storage_full')
    expect(view.you.items.capsule).toBe(5)
  })

  it('limits new QR codes per day but not known ones', async () => {
    const known = 'cd'.repeat(32)
    const { client } = await playing('fire', (save) => {
      save.daily.scans = 30
      save.scans[known] = { caught: false, lastDay: '2000-01-01' }
    })
    client.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME } })
    expect((await client.next('error')).code).toBe('scan_limit')
    await encounter(client, known)
  })

  it('levels up and evolves in one reward, and reports the change', async () => {
    const { client, player } = await playing('fire', (save) => {
      const monster = save.monsters[save.party[0]!]!
      Object.assign(monster, { level: 9, exp: expToNext(9) - 1, hp: statsOf(monster.genome, 9).hp })
    })
    const { end } = await winAgainstGrass(client)
    const [growth] = end.rewards.growth
    expect(growth).toMatchObject({ id: player.party[0], from: 9, to: 10, evolved: true })
    expect(end.player.monsters[player.party[0]!]!.level).toBe(10)
  })

  it('heals the party and takes a tenth of the coins when everyone faints', async () => {
    const { client, player } = await playing('wood', (save) => {
      save.monsters[save.party[0]!]!.hp = 1
    })
    client.send({ type: 'battle.start', source: { type: 'trainer', id: 'champion' } })
    let { view } = await client.next('battle.state')
    while (view.phase !== 'over') {
      client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'move', move: 'tackle' } })
      view = (await client.next('battle.turn')).view
    }
    const end = await client.next('battle.end')
    expect(end).toMatchObject({ result: 'lose', rewards: { whiteout: 20 } })
    expect(end.player.coins).toBe(180)
    expect(end.player.monsters[player.party[0]!]!.hp).toBe(statsOf(STARTERS.wood, 5).hp)
  })

  it('pays a trainer bonus on the first win only', async () => {
    const { client } = await playing('fire', overpowered)
    const fight = async () => {
      client.send({ type: 'battle.start', source: { type: 'trainer', id: 'rookie' } })
      let { view } = await client.next('battle.state')
      while (view.phase !== 'over') {
        client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'move', move: 'tackle' } })
        view = (await client.next('battle.turn')).view
      }
      return (await client.next('battle.end')).rewards
    }
    expect(await fight()).toMatchObject({ firstClear: true, coins: 235 })
    expect(await fight()).toMatchObject({ firstClear: false, coins: 135 })
  })
})
