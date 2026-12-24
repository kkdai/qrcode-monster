import { afterEach, describe, expect, it } from 'vitest'
import type { Config } from '../src/config.ts'
import { STARTERS, createBattle, createRng, type ServerMessage, type TeamInit } from '../../shared/src/index.ts'
import { BattleRoom } from '../src/rooms.ts'
import { testServer, type Client } from './helpers.ts'

let server: Awaited<ReturnType<typeof testServer>>
afterEach(() => server?.stop())

async function match(overrides: Partial<Config> = {}) {
  server = await testServer({ pvpTurnMs: 60_000, pvpDisconnectMs: 60_000, ...overrides })
  const host = await server.createPlayer('Host', 'fire')
  const guest = await server.createPlayer('Guest', 'water')
  await server.edit(host.id, (save) => {
    const monster = save.monsters[save.party[0]!]!
    monster.hp = 1
    save.monsters.bench = { ...monster, id: 'bench', nickname: 'Secret' }
    save.party.push('bench')
  })
  const a = await server.connect(host.token)
  const b = await server.connect(guest.token)
  await a.next('ready')
  await b.next('ready')
  a.send({ type: 'pvp.create' })
  const { code } = await a.next('pvp.waiting')
  b.send({ type: 'pvp.join', code: code! })
  const viewA = (await a.next('battle.state')).view
  const viewB = (await b.next('battle.state')).view
  return { host: { ...host, client: a, view: viewA }, guest: { ...guest, client: b, view: viewB }, code: code! }
}

const act = (client: Client, view: { battleId: string; turn: number }, move = 'tackle') =>
  client.send({
    type: 'battle.action',
    battleId: view.battleId,
    turn: view.turn,
    action: { type: 'move', move: move as 'tackle' },
  })

describe('PvP', () => {
  it('does not tell players they were replaced when the server shuts down', async () => {
    const { host } = await match()
    const code = host.client.closeCode
    await server.shutdown()
    expect(await code).not.toBe(4000)
  })

  it('levels both sides to 25 with full HP and leaves the saved HP alone', async () => {
    const { host } = await match()
    expect(host.view.you.party.map((m) => [m.level, m.hp === m.maxHp])).toEqual([
      [25, true],
      [25, true],
    ])
    host.client.send({ type: 'battle.action', battleId: host.view.battleId, turn: 1, action: { type: 'forfeit' } })
    const end = await host.client.next('battle.end')
    expect(end.player.monsters[host.player.party[0]!]!.hp).toBe(1)
  })

  it('plays without gear, which still applies against trainers', async () => {
    server = await testServer({ pvpTurnMs: 60_000 })
    const host = await server.createPlayer('Host', 'fire')
    const guest = await server.createPlayer('Guest', 'water')
    await server.edit(host.id, (save) => {
      save.monsters[save.party[0]!]!.gear = 'powerBank'
    })
    const a = await server.connect(host.token)
    const b = await server.connect(guest.token)
    await a.next('ready')
    await b.next('ready')

    a.send({ type: 'battle.start', source: { type: 'trainer', id: 'rookie' } })
    const solo = (await a.next('battle.state')).view
    expect(solo.you.party[0]).toMatchObject({ gear: 'powerBank', energy: 3 })
    a.send({ type: 'battle.action', battleId: solo.battleId, turn: 1, action: { type: 'forfeit' } })
    await a.next('battle.end')

    a.send({ type: 'pvp.create' })
    const { code } = await a.next('pvp.waiting')
    b.send({ type: 'pvp.join', code: code! })
    expect((await a.next('battle.state')).view.you.party[0]).toMatchObject({ gear: null, energy: 2, level: 25 })
  })

  it('does not reveal the foe bench or a chosen action', async () => {
    const { host, guest } = await match()
    expect(guest.view.foe).toMatchObject({ name: 'Host', size: 2, standing: 2 })
    act(host.client, host.view)
    await host.client.next('battle.state')
    await new Promise((done) => setTimeout(done, 50))
    const seen = JSON.stringify(guest.client.log.filter((message) => message.type.startsWith('battle')))
    expect(seen).not.toContain('Secret')
    expect(seen).not.toContain('bench')
    expect(seen).not.toContain(host.player.party[0]!)
    expect(guest.client.log.filter((message) => message.type.startsWith('battle'))).toHaveLength(1)
  })

  it('rejects a second choice in the same turn', async () => {
    const { host } = await match()
    act(host.client, host.view)
    act(host.client, host.view)
    expect((await host.client.next('error')).code).toBe('already_submitted')
  })

  it('plays tackle for both sides when both time out', async () => {
    const { host, guest } = await match({ pvpTurnMs: 80 })
    for (const player of [host, guest]) {
      const { events, view } = await player.client.next('battle.turn')
      expect(events.filter((event) => event.type === 'move').map((event) => event.move)).toEqual(['tackle', 'tackle'])
      expect(view.turn).toBe(2)
    }
  })

  it('counts a disconnect that lasts too long as a loss, rewarded once', async () => {
    const { host, guest } = await match({ pvpDisconnectMs: 100 })
    guest.client.close()
    const end = await host.client.next('battle.end')
    expect(end).toMatchObject({ result: 'win', rewards: { coins: 100 } })
    expect(end.player.pvp).toEqual({ wins: 1, losses: 0 })
    const { body } = await server.call('GET', '/api/me', guest.token)
    expect(body.player).toMatchObject({ coins: 230, pvp: { wins: 0, losses: 1 } })
  })

  it('restores the battle for a player who reconnects in time', async () => {
    const { host, guest } = await match({ pvpDisconnectMs: 500 })
    act(guest.client, guest.view)
    await guest.client.next('battle.state')
    guest.client.close()
    await guest.client.closed
    const again = await server.connect(guest.token)
    const { view } = await again.next('battle.state')
    expect(view).toMatchObject({ battleId: guest.view.battleId, submitted: true, actions: [] })
    await new Promise((done) => setTimeout(done, 600))
    act(host.client, host.view)
    expect((await again.next('battle.turn')).view.turn).toBe(2)
  })

  it('stops paying after ten rewarded matches in a day', async () => {
    const { host, guest } = await match()
    await server.edit(host.id, (save) => {
      save.daily.pvp = 10
    })
    guest.client.send({ type: 'battle.action', battleId: guest.view.battleId, turn: 1, action: { type: 'forfeit' } })
    const end = await host.client.next('battle.end')
    expect(end).toMatchObject({ result: 'win', rewards: { coins: 0 } })
  })

  it('pairs two quick-match players and refuses unknown room codes', async () => {
    const { host, guest, code } = await match()
    guest.client.send({ type: 'battle.action', battleId: guest.view.battleId, turn: 1, action: { type: 'forfeit' } })
    await guest.client.next('battle.end')
    await host.client.next('battle.end')
    guest.client.send({ type: 'pvp.join', code })
    expect((await guest.client.next('error')).code).toBe('room_not_found')
    host.client.send({ type: 'pvp.quick' })
    await host.client.next('pvp.waiting')
    guest.client.send({ type: 'pvp.quick' })
    expect((await guest.client.next('battle.state')).view.foe.name).toBe('Host')
  })

  it('tells a player when the opponent drops and when they come back', async () => {
    const { host, guest } = await match()
    expect(host.view.foeAway).toBeNull()
    guest.client.close()
    const gone = await host.client.next('battle.state')
    expect(gone.view.foeAway).toBeGreaterThan(50_000)
    const again = await server.connect(guest.token)
    await again.next('battle.state')
    expect((await host.client.next('battle.state')).view.foeAway).toBeNull()
  })

  it('lets a player forfeit while waiting for the opponent', async () => {
    const { host, guest } = await match()
    act(host.client, host.view)
    await host.client.next('battle.state')
    host.client.send({ type: 'battle.action', battleId: host.view.battleId, turn: 1, action: { type: 'forfeit' } })
    expect((await host.client.next('battle.end')).result).toBe('lose')
    expect((await guest.client.next('battle.end')).result).toBe('win')
  })

  it('delivers the result to a player who was away when the battle ended', async () => {
    const { host, guest } = await match({ pvpDisconnectMs: 100 })
    guest.client.close()
    await host.client.next('battle.end')
    const again = await server.connect(guest.token)
    await again.next('ready')
    expect(again.log.map((message) => message.type)).toEqual(['battle.end', 'ready'])
    expect(again.log[0]).toMatchObject({ result: 'lose' })
  })
})

async function finished() {
  const players = await match()
  const { host, guest } = players
  host.client.send({ type: 'battle.action', battleId: host.view.battleId, turn: 1, action: { type: 'forfeit' } })
  await host.client.next('battle.end')
  await guest.client.next('battle.end')
  return players
}

describe('rematch', () => {
  it('starts a new battle once both ask', async () => {
    const { host, guest } = await finished()
    host.client.send({ type: 'pvp.rematch' })
    await host.client.next('pvp.waiting')
    await guest.client.next('pvp.offer')
    guest.client.send({ type: 'pvp.rematch' })
    const next = (await guest.client.next('battle.state')).view
    expect(next.battleId).not.toBe(guest.view.battleId)
    expect((await host.client.next('battle.state')).view.battleId).toBe(next.battleId)
  })

  it('tells the player asking that the opponent left', async () => {
    const { host, guest } = await finished()
    host.client.send({ type: 'pvp.rematch' })
    await host.client.next('pvp.waiting')
    guest.client.send({ type: 'pvp.cancel' })
    expect((await host.client.next('error')).code).toBe('foe_left')
    host.client.send({ type: 'pvp.rematch' })
    expect((await host.client.next('error')).code).toBe('foe_left')
  })

  it('refuses a rematch with an opponent who disconnected', async () => {
    const { host, guest } = await finished()
    guest.client.close()
    await guest.client.closed
    await new Promise((done) => setTimeout(done, 50))
    host.client.send({ type: 'pvp.rematch' })
    expect((await host.client.next('error')).code).toBe('foe_left')
  })

  it('does not let quick match or a room code take a rematch seat', async () => {
    const { host } = await finished()
    host.client.send({ type: 'pvp.rematch' })
    await host.client.next('pvp.waiting')
    const other = await server.createPlayer('Other')
    const client = await server.connect(other.token)
    await client.next('ready')
    client.send({ type: 'pvp.quick' })
    expect((await client.next('pvp.waiting')).code).toBeNull()
  })
})

describe('when both monsters fall together', () => {
  it('waits for both players to pick a replacement', () => {
    const team = (name: string, genome: string): TeamInit => ({
      name,
      members: [{ id: 'a', genome, level: 25 }, { id: 'b', genome, level: 25 }],
    })
    const state = createBattle({ kind: 'pvp', teams: [team('A', STARTERS.fire), team('B', STARTERS.water)] })
    state.teams[0].members[0]!.hp = 0
    state.teams[1].members[0]!.hp = 0
    state.phase = { type: 'replace', sides: [0, 1] }
    const inbox: Record<string, ServerMessage[]> = { a: [], b: [] }
    const room = new BattleRoom({
      id: 'r',
      state,
      players: ['a', 'b'],
      rng: createRng(1),
      turnMs: null,
      disconnectMs: 1000,
      send: (player, message) => inbox[player]!.push(message),
      settle: async () => {},
      closed: () => {},
    })
    expect(room.submit('a', 1, { type: 'switch', index: 1 })).toBeNull()
    expect(inbox.a!.at(-1)).toMatchObject({ type: 'battle.state', view: { submitted: true, actions: [] } })
    expect(inbox.b).toEqual([])
    expect(room.submit('b', 1, { type: 'switch', index: 1 })).toBeNull()
    for (const player of ['a', 'b']) {
      expect(inbox[player]!.at(-1)).toMatchObject({ type: 'battle.turn', view: { phase: 'choose', turn: 2, you: { active: 1 } } })
    }
    room.dispose()
  })
})
