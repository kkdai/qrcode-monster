import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Firestore } from '@google-cloud/firestore'
import WebSocket from 'ws'
import { familyGenome } from '../../shared/src/index.ts'
import { testServer } from './helpers.ts'
import { FileStore } from '../src/store/file.ts'
import { FirestoreStore } from '../src/store/firestore.ts'
import { newPlayer } from '../src/game.ts'

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

describe('input validation', () => {
  it('rejects bad input without changing anything', async () => {
    server = await testServer()
    const { token, player } = await server.createPlayer()
    const bad = [
      server.call('POST', '/api/players', undefined, { name: ' ', starter: 'fire' }),
      server.call('POST', '/api/players', undefined, { name: 'x', starter: 'constructor' }),
      server.call('POST', '/api/players', undefined, '{'),
      server.call('POST', '/api/shop', token, { item: 'potion', qty: -5 }),
      server.call('POST', '/api/shop', token, { item: 'potion', qty: 99 }),
      server.call('POST', '/api/party', token, { ids: [player.party[0], player.party[0]] }),
      server.call('POST', '/api/party', token, { ids: ['__proto__'] }),
      server.call('POST', `/api/monsters/${player.party[0]}/release`, token),
    ]
    expect((await Promise.all(bad)).map((r) => r.body.error)).toEqual([
      'bad_request',
      'bad_request',
      'bad_request',
      'bad_request',
      'not_enough_coins',
      'invalid_party',
      'not_found',
      'last_monster',
    ])
    expect((await server.call('GET', '/api/me', token)).body.player).toEqual(player)
  })

  it('rejects a wrong secret or a path as player id, and never returns the hash', async () => {
    server = await testServer()
    const { token, id, player } = await server.createPlayer()
    for (const forged of [`${id}.wrong`, '../../etc/passwd.x', id, '']) {
      expect((await server.call('GET', '/api/me', forged)).status).toBe(401)
    }
    expect(player).not.toHaveProperty('tokenHash')
    expect((await server.call('GET', '/api/me', token)).body.player).not.toHaveProperty('tokenHash')
  })

  it('limits player creation per address', async () => {
    server = await testServer({ createPerHour: 2 })
    await server.createPlayer()
    await server.createPlayer()
    const third = await server.call('POST', '/api/players', undefined, { name: 'c', starter: 'fire' })
    expect(third).toMatchObject({ status: 429, body: { error: 'rate_limited' } })
  })

  it('requires auth on the socket, rejects junk and cuts off oversized messages', async () => {
    server = await testServer({ wsMessagesPerSecond: 3 })
    const socket = new WebSocket(server.base.replace('http', 'ws') + '/ws')
    const codes: string[] = []
    socket.on('message', (data) => codes.push(JSON.parse(data.toString()).code))
    await new Promise((done) => socket.once('open', done))
    for (const raw of ['{"type":"pvp.quick"}', 'not json', '{"type":"battle.start","source":{"type":"scan","genome":"WIFI:pw"}}', '{}']) {
      socket.send(raw)
    }
    await new Promise((done) => setTimeout(done, 100))
    expect(codes.sort()).toEqual(['bad_request', 'bad_request', 'rate_limited', 'unauthorized'])
    const closed = new Promise<number>((done) => socket.once('close', done))
    socket.send('x'.repeat(5000))
    expect(await closed).toBe(1009)
  })
})

describe('stores', () => {
  it('serializes concurrent updates to one player', async () => {
    server = await testServer()
    const { id } = await server.createPlayer()
    await Promise.all(Array.from({ length: 20 }, () => server!.edit(id, (save) => void (save.coins += 1))))
    expect((await server.store.get(id))!.coins).toBe(220)
  })

  it('writes nothing when an update throws', async () => {
    server = await testServer()
    const { id } = await server.createPlayer()
    await expect(
      server.edit(id, (save) => {
        save.coins = 0
        throw new Error('no')
      }),
    ).rejects.toThrow('no')
    expect((await server.store.get(id))!.coins).toBe(200)
  })

  it('updates Firestore saves inside a transaction and upgrades legacy saves identically to FileStore', async () => {
    const id = 'a'.repeat(32)
    const scanned = familyGenome('water', 5)
    const base = newPlayer({ id, tokenHash: 'h', name: 'n', starter: 'fire', monsterId: 'm', now: 0 })
    const legacy = {
      id: base.id,
      tokenHash: base.tokenHash,
      name: base.name,
      coins: base.coins,
      items: base.items,
      party: base.party,
      monsters: { m: { ...base.monsters.m!, level: 12 } },
      scans: { [scanned]: { caught: true, lastDay: '2026-01-01' } },
      daily: { day: '2026-01-01', scans: 1, pvp: 0 },
      trainersBeaten: [],
      pvp: { wins: 0, losses: 0 },
      createdAt: 0,
    }

    const docs = new Map<string, string>([[id, JSON.stringify(legacy)]])
    const read = () => ({ data: () => (docs.has(id) ? JSON.parse(docs.get(id)!) : undefined) })
    const ref = {
      create: async (data: unknown) => void docs.set(id, JSON.stringify(data)),
      get: async () => read(),
    }
    const fake = {
      collection: () => ({ doc: () => ref }),
      runTransaction: (run: (transaction: unknown) => unknown) =>
        run({ get: async () => read(), set: (_: unknown, data: unknown) => docs.set(id, JSON.stringify(data)) }),
    }
    const firestore = new FirestoreStore(fake as unknown as Firestore)

    server = await testServer()
    const fileStore = server.store as FileStore
    await writeFile(join(server.dataDir, `${id}.json`), JSON.stringify(legacy))

    const fromFile = await fileStore.get(id)
    const fromFirestore = await firestore.get(id)
    expect(fromFile).toEqual(fromFirestore)
    expect(fromFile!.families).toEqual({ 'fire-0': 2, 'water-5': 1 })
    expect(fromFile!.dexClaimed).toBe(0)
    expect(fromFile!.quests).toEqual({ day: '2026-01-01', progress: [0, 0, 0] })

    expect(await firestore.update(id, (save) => (save.coins += 5))).toBe(205)
    expect(JSON.parse(docs.get(id)!).coins).toBe(205)
    expect(JSON.parse(docs.get(id)!).families).toEqual({ 'fire-0': 2, 'water-5': 1 })
    await expect(firestore.update('b'.repeat(32).replace(/b/g, 'z'), () => 1)).rejects.toThrow('not_found')
  })
})
