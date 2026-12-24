import { afterEach, describe, expect, it } from 'vitest'
import { familyKeyOf, statsOf, type BattleView, type GameEvent, type GameRoute } from '../../shared/src/index.ts'
import { generateEventKey, parseSigningKey, signEventToken } from '../src/events.ts'
import { assertValidRoute } from '../src/routes.ts'
import { testServer, type Client } from './helpers.ts'

const key = generateEventKey(1)
const signing = parseSigningKey(key.privateKey)
// Two days before the 2027 Lunar New Year, Taipei.
const NOW = Date.parse('2027-02-04T12:00:00+08:00')
const DAY = 86_400_000

let server: Awaited<ReturnType<typeof testServer>> | undefined
let clock = NOW
afterEach(async () => {
  await server?.stop()
  server = undefined
  clock = NOW
})

const text = (value: string) => ({ 'zh-TW': value, en: value, ja: value })
const ids = Array.from({ length: 5 }, (_, index) => String(index + 1).repeat(16))
const route: GameRoute = {
  routeId: 'abababababababab',
  name: text('walk'),
  title: text('walker'),
  stops: ids.map((eventId) => ({ eventId, name: text(eventId.slice(0, 2)) })),
  startsAt: NOW - DAY,
  endsAt: NOW + DAY,
  reward: { element: 'wood', family: 17 },
  createdAt: NOW,
}

async function start() {
  server = await testServer({ eventPublicKeys: key.publicKey, now: () => clock })
  for (const eventId of ids) {
    const event: GameEvent = {
      eventId,
      name: text('stop'),
      startsAt: NOW - DAY,
      endsAt: NOW + 30 * DAY,
      limit: 1,
      level: 2,
      spawns: [{ element: 'fire', family: 16, weight: 1 }],
      disabled: false,
      rotating: false,
      createdAt: NOW,
    }
    await server.store.putEvent(event)
  }
  await server.store.putRoute(route)
  return server
}

const scan = async (token: string, stop: number) =>
  (await server!.call('POST', '/api/event/peek', token, { token: signEventToken(signing, ids[stop]!) })).body

async function visitor() {
  const me = await server!.createPlayer('Guest', 'water')
  await server!.edit(me.id, (save) => {
    const monster = save.monsters[save.party[0]!]!
    monster.level = 40
    monster.hp = statsOf(monster.genome, 40).hp
  })
  const client = await server!.connect(me.token)
  await client.next('ready')
  return { ...me, client }
}

async function meet(client: Client, bonus: string, action: 'run' | 'capsule') {
  client.send({ type: 'battle.start', source: { type: 'bonus', bonus } })
  let view: BattleView = (await client.next('battle.state')).view
  while (view.phase !== 'over') {
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: action } })
    view = (await client.next('battle.turn')).view
  }
  return client.next('battle.end')
}

const refused = async (client: Client, bonus: string) => {
  client.send({ type: 'battle.start', source: { type: 'bonus', bonus } })
  return (await client.next('error')).code
}

describe('stamp routes', () => {
  it('stamps each stop once, in any order, and counts a completion once however often it is resent', async () => {
    const { store } = await start()
    const me = await visitor()
    for (const stop of [3, 0, 4, 1]) expect((await scan(me.token, stop)).stamps).toHaveLength(1)
    expect((await scan(me.token, 1)).stamps).toEqual([])
    expect((await scan(me.token, 2)).stamps[0]).toMatchObject({ count: 5, total: 5, completed: text('walker') })
    expect((await scan(me.token, 2)).stamps).toEqual([])

    expect(await store.getRouteStats(route.routeId)).toEqual({ done: 1, ...Object.fromEntries(ids.map((id) => [id, 1])) })
    const listed = (await server!.call('GET', '/api/routes', me.token)).body
    expect(listed.titles).toEqual([{ routeId: route.routeId, title: text('walker') }])
    expect(listed.routes[0]).toMatchObject({ completed: true, claimed: false })
  })

  it('keeps the promised family waiting until captured, then gives it no second time', async () => {
    await start()
    const me = await visitor()
    expect(await refused(me.client, route.routeId)).toBe('bonus_unavailable')
    for (let stop = 0; stop < 5; stop++) await scan(me.token, stop)

    // It survives the route's end, and so does the title.
    clock += 3 * DAY
    await meet(me.client, route.routeId, 'run')
    // Running is not a miss; three real ones make the next capsule certain.
    await server!.edit(me.id, (save) => {
      expect(save.routes[route.routeId]!.misses).toBe(0)
      save.routes[route.routeId]!.misses = 3
    })
    expect((await meet(me.client, route.routeId, 'capsule')).rewards.caught).not.toBeNull()
    const player = (await server!.call('GET', '/api/me', me.token)).body.player
    const families = Object.values(player.monsters as Record<string, { genome: string }>).map((monster) => familyKeyOf(monster.genome))
    expect(families.filter((family) => family === 'wood-17')).toHaveLength(1)
    expect(await refused(me.client, route.routeId)).toBe('bonus_unavailable')
    expect(player.titles).toHaveLength(1)
  })

  it('stamps nothing outside its dates', async () => {
    await start()
    const me = await visitor()
    clock += 2 * DAY
    expect((await scan(me.token, 0)).stamps).toEqual([])
  })

  it('turns down a route the tool should not store', async () => {
    const { store } = await start()
    await expect(assertValidRoute(store, route)).resolves.toBeUndefined()
    const bad: Array<Partial<GameRoute>> = [
      { stops: route.stops.slice(0, 4) },
      { stops: [...route.stops.slice(0, 4), route.stops[0]!] },
      { stops: [...route.stops.slice(0, 4), { eventId: 'f'.repeat(16), name: text('gone') }] },
      { endsAt: route.startsAt },
      { title: text('') },
      { reward: { element: 'wood', family: 999 } },
    ]
    for (const change of bad) await expect(assertValidRoute(store, { ...route, ...change })).rejects.toThrow()
  })
})

describe('festivals', () => {
  const festival = async (token: string) => (await server!.call('GET', '/api/festival', token)).body.festival

  it('lets a first-day player work on the running festival, and meet its family once', async () => {
    await start()
    const me = await visitor()
    expect(await festival(me.token)).toMatchObject({ id: 'newyear', unlocked: false, claimed: false })
    me.client.send({ type: 'battle.start', source: { type: 'scan', genome: 'ab'.repeat(32) } })
    const { view } = await me.client.next('battle.state')
    me.client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'run' } })
    await me.client.next('battle.end')
    expect((await festival(me.token)).quests.find((quest: { kind: string }) => quest.kind === 'scan').progress).toBe(1)

    await server!.edit(me.id, (save) => {
      save.festival = { key: 'newyear:2027', progress: [3, 1, 2], misses: 3, claimed: false }
    })
    const { client } = me
    expect((await meet(client, 'festival', 'capsule')).rewards.caught).not.toBeNull()
    expect(await festival(me.token)).toMatchObject({ claimed: true })
    expect(await refused(client, 'festival')).toBe('bonus_unavailable')

    // Next year it can be earned again.
    clock = Date.parse('2028-01-26T12:00:00+08:00')
    expect(await festival(me.token)).toMatchObject({ id: 'newyear', claimed: false, quests: [{ progress: 0 }, { progress: 0 }, { progress: 0 }] })
  })

  it('has nothing to offer between festivals', async () => {
    await start()
    const me = await visitor()
    clock = Date.parse('2027-05-01T12:00:00+08:00')
    expect(await festival(me.token)).toBeNull()
    expect(await refused(me.client, 'festival')).toBe('bonus_unavailable')
  })
})

describe('official addresses', () => {
  it('tells anyone which other addresses belong to this service', async () => {
    server = await testServer({ officialOrigins: ['https://second.example'] })
    expect((await server.call('GET', '/api/config')).body).toEqual({ origins: ['https://second.example'] })
  })
})
