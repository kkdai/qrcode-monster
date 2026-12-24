import { afterEach, describe, expect, it } from 'vitest'
import { DEX_MILESTONES, ELEMENTS, FAMILIES_PER_ELEMENT, expToNext, familyGenome, isEventGenome, statsOf, type BattleView } from '../../shared/src/index.ts'
import { testServer } from './helpers.ts'

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

const event = familyGenome('fire', FAMILIES_PER_ELEMENT)

describe('event monsters on the server', () => {
  it('refuses a scan that carries the event suffix', async () => {
    server = await testServer()
    const me = await server.createPlayer('Forger', 'fire')
    const client = await server.connect(me.token)
    await client.next('ready')
    client.send({ type: 'battle.start', source: { type: 'scan', genome: event } })
    expect((await client.next('error')).code).toBe('bad_request')
  })

  it('battles, levels up, evolves and is released like any other', async () => {
    server = await testServer()
    const me = await server.createPlayer('Guest', 'water')
    await server.edit(me.id, (save) => {
      save.monsters.ev = { id: 'ev', genome: event, level: 9, exp: expToNext(9) - 1, hp: statsOf(event, 9).hp, caughtAt: 0 }
      save.party = ['ev', ...save.party]
    })
    const client = await server.connect(me.token)
    await client.next('ready')
    client.send({ type: 'battle.start', source: { type: 'grass' } })
    let view: BattleView = (await client.next('battle.state')).view
    while (view.phase !== 'over') {
      client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'move', move: 'tackle' } })
      view = (await client.next('battle.turn')).view
    }
    const end = await client.next('battle.end')
    expect(end.result).toBe('win')
    expect(end.player.monsters.ev!.level).toBe(10)
    expect(end.player.monsters.ev!.genome).toBe(event)
    expect(end.player.families[`fire-${FAMILIES_PER_ELEMENT}`]).toBe(2)

    await server.call('POST', '/api/party', me.token, { ids: end.player.party.filter((id) => id !== 'ev') })
    const released = await server.call('POST', '/api/monsters/ev/release', me.token)
    expect(released.status).toBe(200)
    expect(released.body.shards.fire).toBeGreaterThan(0)
    expect(released.body.player.families[`fire-${FAMILIES_PER_ELEMENT}`]).toBe(2)
  })

  it('does not count towards the base dex milestones', async () => {
    server = await testServer()
    const me = await server.createPlayer('Collector', 'fire')
    await server.edit(me.id, (save) => {
      // One short of the first milestone in the base dex, plenty of event families on top.
      for (let i = Object.keys(save.families).length; i < DEX_MILESTONES[0]!.count - 1; i++) save.families[`water-${i}`] = 1
      for (const element of ELEMENTS) save.families[`${element}-${FAMILIES_PER_ELEMENT}`] = 1
    })
    expect(await server.call('POST', '/api/dex/claim', me.token)).toMatchObject({ status: 400, body: { error: 'bad_request' } })
  })
  it.each([
    ['fire', 'water'],
    ['electric', 'wood'],
  ] as const)('plays an online match with %s against %s', async (mine, theirs) => {
    server = await testServer({ pvpTurnMs: 60_000 })
    const sides = []
    for (const element of [mine, theirs]) {
      const player = await server.createPlayer(element, 'fire')
      const genome = familyGenome(element, FAMILIES_PER_ELEMENT)
      await server.edit(player.id, (save) => {
        save.monsters.ev = { id: 'ev', genome, level: 25, exp: 0, hp: statsOf(genome, 25).hp, caughtAt: 0 }
        save.party = ['ev']
      })
      const client = await server.connect(player.token)
      await client.next('ready')
      sides.push({ client, genome })
    }
    const [a, b] = [sides[0]!.client, sides[1]!.client]
    a.send({ type: 'pvp.create' })
    const { code } = await a.next('pvp.waiting')
    b.send({ type: 'pvp.join', code: code! })
    let view: BattleView = (await a.next('battle.state')).view
    await b.next('battle.state')
    expect([view.you.party[0]!.genome, view.foe.active.genome]).toEqual(sides.map((side) => side.genome))
    while (view.phase !== 'over') {
      for (const client of [a, b]) {
        client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'move', move: 'tackle' } })
      }
      view = (await a.next('battle.turn')).view
      await b.next('battle.turn')
    }
    const results = [(await a.next('battle.end')).result, (await b.next('battle.end')).result]
    expect(results.sort()).toEqual(['lose', 'win'])
  })

  it('goes on cards, friend lists, clone battles and raids without counting toward the 64', async () => {
    server = await testServer()
    const host = await server.createPlayer('Host', 'water')
    const guest = await server.createPlayer('Guest', 'water')
    await server.edit(host.id, (save) => {
      save.monsters.ev = { id: 'ev', genome: event, level: 20, exp: 0, hp: statsOf(event, 20).hp, caughtAt: 0 }
      save.party = ['ev']
      save.families[`fire-${FAMILIES_PER_ELEMENT}`] = 2
    })
    const hostCard = (await server.call('POST', '/api/card', host.token)).body.card.cardId
    const guestCard = (await server.call('POST', '/api/card', guest.token)).body.card.cardId

    const shown = (await server.call('GET', `/api/cards/${hostCard}`, guest.token)).body.card
    expect(shown.dexCount).toBe(1)
    expect(shown.party).toEqual([{ genome: event, level: 20 }])

    await server.call('POST', `/api/cards/${hostCard}/friend`, guest.token)
    await server.call('POST', `/api/cards/${guestCard}/friend`, host.token)
    const friend = (await server.call('GET', '/api/friends', guest.token)).body.friends[0]
    expect(friend.dexCount).toBe(1)
    expect(friend.party).toEqual([{ genome: event, level: 20 }])

    const challenger = await server.connect(guest.token)
    await challenger.next('ready')
    challenger.send({ type: 'battle.start', source: { type: 'card', cardId: hostCard } })
    expect((await challenger.next('battle.state')).view.foe.active.genome).toBe(event)

    const raider = await server.connect(host.token)
    await raider.next('ready')
    raider.send({ type: 'battle.start', source: { type: 'raid' } })
    const view = (await raider.next('battle.state')).view
    expect(view.you.party[0]!.genome).toBe(event)
    expect(isEventGenome(view.foe.active.genome)).toBe(false)
  })
})
