import { afterEach, describe, expect, it } from 'vitest'
import { GEARS, STARTERS, knownMoves, movesOf, statsOf, upgradeSave, type PublicPlayer } from '../../shared/src/index.ts'
import { testServer } from './helpers.ts'

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

/** A player with shards to spend and a second, releasable monster at Lv.35. */
async function workshop() {
  server = await testServer()
  const { token, id, player } = await server.createPlayer('Lina', 'fire')
  await server.edit(id, (save) => {
    save.shards = { fire: 40, water: 40, electric: 40, wood: 40 }
    save.monsters['m-two'] = { id: 'm-two', genome: STARTERS.water, level: 35, exp: 0, hp: statsOf(STARTERS.water, 35).hp, caughtAt: 1 }
  })
  const me = async (): Promise<PublicPlayer> => (await server!.call('GET', '/api/me', token)).body.player
  const post = (path: string, body?: unknown) => server!.call('POST', path, token, body)
  return { server, token, id, starter: player.party[0]!, me, post }
}

describe('gear and move choice', () => {
  it('charges once for a craft request that arrives twice, even after the piece was put on', async () => {
    const { post, me, starter } = await workshop()
    const request = { gear: 'helmet', owned: 0 }
    expect((await post('/api/gear/craft', request)).status).toBe(200)
    expect((await post(`/api/monsters/${starter}/gear`, { gear: 'helmet' })).status).toBe(200)
    expect((await post('/api/gear/craft', request)).status).toBe(200)

    const after = await me()
    expect(after.shards).toEqual({ fire: 30, water: 40, electric: 40, wood: 30 })
    expect(after.gear).toEqual({})
    expect(after.monsters[starter]!.gear).toBe('helmet')
  })

  it('charges once when the same craft request is sent twice at the same moment', async () => {
    const { post, me } = await workshop()
    await Promise.all([post('/api/gear/craft', { gear: 'coupon', owned: 0 }), post('/api/gear/craft', { gear: 'coupon', owned: 0 })])
    const after = await me()
    expect(after.gear).toEqual({ coupon: 1 })
    expect(after.shards.fire).toBe(40 - GEARS.coupon.cost.fire!)
  })

  it('refuses a craft the shards cannot pay for, and malformed requests', async () => {
    const { server, id, post, me } = await workshop()
    await server.edit(id, (save) => {
      save.shards.wood = 29
    })
    expect((await post('/api/gear/craft', { gear: 'spikyCase', owned: 0 })).body.error).toBe('not_enough_shards')
    expect((await post('/api/gear/craft', { gear: 'spikyCase', owned: 3 })).body.error).toBe('bad_request')
    expect((await post('/api/gear/craft', { gear: 'jetpack', owned: 0 })).body.error).toBe('bad_request')
    expect((await post('/api/gear/craft', { gear: 'helmet' })).body.error).toBe('bad_request')
    expect((await me()).shards.wood).toBe(29)
  })

  it('moves one piece between the bag and monsters without copying it', async () => {
    const { post, me, starter } = await workshop()
    await post('/api/gear/craft', { gear: 'helmet', owned: 0 })
    await post('/api/gear/craft', { gear: 'plug', owned: 0 })
    await post(`/api/monsters/${starter}/gear`, { gear: 'helmet' })
    expect((await post('/api/monsters/m-two/gear', { gear: 'helmet' })).body.error).toBe('no_gear')
    await post(`/api/monsters/${starter}/gear`, { gear: 'plug' })
    expect((await me()).gear).toEqual({ helmet: 1 })
    await post(`/api/monsters/${starter}/gear`, { gear: null })
    await post(`/api/monsters/${starter}/gear`, { gear: null })
    const after = await me()
    expect(after.gear).toEqual({ helmet: 1, plug: 1 })
    expect(after.monsters[starter]!.gear).toBeUndefined()
  })

  it('puts the gear of released monsters back in the bag, one by one and in batches', async () => {
    const { server, id, post, me } = await workshop()
    await server.edit(id, (save) => {
      save.monsters['m-three'] = { ...save.monsters['m-two']!, id: 'm-three', gear: 'sparkler' }
      save.monsters['m-two']!.gear = 'sparkler'
      save.monsters['m-four'] = { ...save.monsters['m-two']!, id: 'm-four', gear: 'bandaid' }
    })
    await post('/api/monsters/m-four/release')
    expect((await me()).gear).toEqual({ bandaid: 1 })
    await post('/api/monsters/release', { ids: ['m-two', 'm-three'] })
    expect((await me()).gear).toEqual({ bandaid: 1, sparkler: 2 })
  })

  it('accepts only a loadout the monster knows', async () => {
    const { post, me, starter } = await workshop()
    const known = knownMoves(STARTERS.water, 35)
    const chosen = [known[0]!, known[1]!, known[3]!, known[4]!]
    expect((await post('/api/monsters/m-two/moves', { moves: chosen })).status).toBe(200)
    expect((await me()).monsters['m-two']!.moves).toEqual(chosen)
    expect((await post('/api/monsters/m-two/moves', { moves: known.slice(1) })).body.error).toBe('illegal_action')
    expect((await post('/api/monsters/m-two/moves', { moves: known })).body.error).toBe('bad_request')
    // The Lv.5 starter does not know the other monster's fifth move.
    expect((await post(`/api/monsters/${starter}/moves`, { moves: chosen })).body.error).toBe('illegal_action')
  })

  it('refuses every change while a battle is running', async () => {
    const { server, token, post, starter } = await workshop()
    const client = await server.connect(token)
    await client.next('ready')
    client.send({ type: 'battle.start', source: { type: 'grass' } })
    await client.next('battle.state')
    expect((await post('/api/gear/craft', { gear: 'helmet', owned: 0 })).body.error).toBe('in_battle')
    expect((await post(`/api/monsters/${starter}/gear`, { gear: null })).body.error).toBe('in_battle')
    expect((await post('/api/monsters/m-two/moves', { moves: movesOf(STARTERS.water, 35) })).body.error).toBe('in_battle')
  })

  it('keeps gear and moves through a backup restore', async () => {
    const { server, post } = await workshop()
    await post('/api/gear/craft', { gear: 'helmet', owned: 0 })
    await post('/api/gear/craft', { gear: 'plug', owned: 0 })
    await post('/api/monsters/m-two/gear', { gear: 'plug' })
    await post('/api/monsters/m-two/moves', { moves: movesOf(STARTERS.water, 35) })
    const { card } = (await post('/api/backup')).body
    const restored = await server.call('POST', '/api/restore', undefined, { card: card, secret: 'a'.repeat(43) })
    expect(restored.body.player.gear).toEqual({ helmet: 1 })
    expect(restored.body.player.monsters['m-two']).toMatchObject({ gear: 'plug', moves: movesOf(STARTERS.water, 35) })
  })

  it('loads old saves and repairs bad gear and move values', () => {
    const monster = { id: 'a', genome: STARTERS.water, level: 35, exp: 0, hp: 1, caughtAt: 1 }
    const old = upgradeSave({ monsters: { a: monster } })
    expect(old.gear).toEqual({})
    expect(old.monsters.a).toEqual(monster)

    const broken = upgradeSave({
      gear: { helmet: 2.7, plug: -1, coupon: 'many', jetpack: 4 },
      monsters: { a: { ...monster, gear: 'jetpack', moves: ['tackle', 'tackle', 'nothing'] }, b: { ...monster, moves: 'all' } },
    })
    expect(broken.gear).toEqual({ helmet: 2 })
    expect(broken.monsters.a).toEqual(monster)
    expect(broken.monsters.b!.moves).toBeUndefined()
  })
})
