import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  STARTERS,
  familyKeyOf,
  shardYield,
  speciesOf,
  statsOf,
  withFamily,
  type BackupResponse,
  type Element,
  type Genome,
  type Rarity,
  type ReleaseResponse,
  type RestoreResponse,
} from '../../shared/src/index.ts'
import type { Store } from '../src/store/types.ts'
import { testServer } from './helpers.ts'

function genomeFor(element: Element, rarity: Rarity, family = 0): Genome {
  const byte1 = rarity === 'common' ? 0x10 : rarity === 'rare' ? 0xb0 : rarity === 'epic' ? 0xf0 : 0xff
  const base = `00${byte1.toString(16).padStart(2, '0')}0012141618000102030405060708090a0b0c0d0e0f101112131415161718`
  const g = withFamily(base, element, family)
  expect(speciesOf(g).rarity).toBe(rarity)
  return g
}

function addMonster(
  save: { monsters: Record<string, any>; families: Record<string, any> },
  id: string,
  genome: Genome,
  level: number,
  locked?: boolean,
) {
  save.monsters[id] = {
    id,
    genome,
    level,
    exp: 0,
    hp: statsOf(genome, level).hp,
    ...(locked ? { locked: true } : {}),
    caughtAt: Date.now(),
  }
  save.families[familyKeyOf(genome)] = Math.max(save.families[familyKeyOf(genome)] ?? 0, level >= 25 ? 3 : level >= 10 ? 2 : 1)
}

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

describe('lock, shards, batch release, and party presets', () => {
  it('enforces release blocks for locked, party, preset, and last monster, and grants shards without altering dex', async () => {
    server = await testServer()
    const { token, id, player } = await server.createPlayer('Lina', 'fire')
    const starterId = player.party[0]!

    const rareWater = genomeFor('water', 'rare', 2)
    const epicElectric = genomeFor('electric', 'epic', 3)
    const legendaryWood = genomeFor('wood', 'legendary', 4)

    await server.edit(id, (save) => {
      addMonster(save, 'm-rare', rareWater, 15)
      addMonster(save, 'm-epic', epicElectric, 22)
      addMonster(save, 'm-legend', legendaryWood, 35)
    })

    // Save a preset holding m-epic by temporarily putting it in party, saving preset 0, then restoring starter.
    expect((await server.call('POST', '/api/party', token, { ids: [starterId, 'm-epic'] })).status).toBe(200)
    expect((await server.call('POST', '/api/presets/0/save', token, { name: 'Shock' })).status).toBe(200)
    expect((await server.call('POST', '/api/party', token, { ids: [starterId] })).status).toBe(200)

    // Lock m-rare.
    const locked = await server.call('POST', '/api/monsters/m-rare/lock', token, { locked: true })
    expect(locked.status).toBe(200)
    expect(locked.body.player.monsters['m-rare'].locked).toBe(true)

    // Invalid lock payloads fail cleanly.
    expect((await server.call('POST', '/api/monsters/m-rare/lock', token, { locked: 'yes' })).body.error).toBe('bad_request')
    expect((await server.call('POST', '/api/monsters/missing/lock', token, { locked: true })).status).toBe(404)

    // Locked, party, and preset monsters cannot be released.
    expect(await server.call('POST', '/api/monsters/m-rare/release', token)).toMatchObject({ status: 400, body: { error: 'monster_locked' } })
    expect(await server.call('POST', `/api/monsters/${starterId}/release`, token)).toMatchObject({ status: 400, body: { error: 'in_party' } })
    expect(await server.call('POST', '/api/monsters/m-epic/release', token)).toMatchObject({ status: 400, body: { error: 'in_preset' } })

    const beforeRelease = (await server.call('GET', '/api/me', token)).body.player
    expect(beforeRelease.shards).toEqual({ fire: 0, water: 0, electric: 0, wood: 0 })

    // Unlock m-rare and clear preset 0, then release both + legendary.
    await server.call('POST', '/api/monsters/m-rare/lock', token, { locked: false })
    await server.call('POST', '/api/presets/0/clear', token)

    const r1 = await server.call('POST', '/api/monsters/m-rare/release', token)
    expect(r1.status).toBe(200)
    const b1 = r1.body as ReleaseResponse
    expect(b1.released).toBe(1)
    expect(b1.shards).toEqual({ fire: 0, water: shardYield({ genome: rareWater, level: 15 }).count, electric: 0, wood: 0 })
    expect(b1.player.monsters['m-rare']).toBeUndefined()
    // Dex family record stays untouched after release.
    expect(b1.player.families[familyKeyOf(rareWater)]).toBe(2)

    const r2 = await server.call('POST', '/api/monsters/m-legend/release', token)
    expect(r2.status).toBe(200)
    expect(r2.body.shards.wood).toBe(23) // legendary 20 + floor(35/10) = 23
    expect(r2.body.player.shards).toEqual({ fire: 0, water: 4, electric: 0, wood: 23 })
    expect(r2.body.player.families[familyKeyOf(legendaryWood)]).toBe(3)
  })

  it('never double-grants shards on sequential resend, concurrent resend, or store.update retries', async () => {
    let retryOnce = true
    const wrap = (inner: Store): Store => ({
      create: (p) => inner.create(p),
      get: (id) => inner.get(id),
      addStats: (day, delta) => inner.addStats(day, delta),
      getStats: (day) => inner.getStats(day),
      putCard: (cardId, playerId) => inner.putCard(cardId, playerId),
      getCardOwner: (cardId) => inner.getCardOwner(cardId),
      deleteCard: (cardId) => inner.deleteCard(cardId),
      addReport: (report) => inner.addReport(report),
      listReports: () => inner.listReports(),
      getEvent: (id) => inner.getEvent(id),
      putEvent: (e) => inner.putEvent(e),
      listEvents: () => inner.listEvents(),
      addEventStats: (id, d) => inner.addEventStats(id, d),
      getEventStats: (id) => inner.getEventStats(id),
      getRoute: (id) => inner.getRoute(id),
      putRoute: (r) => inner.putRoute(r),
      listRoutes: () => inner.listRoutes(),
      addRouteStats: (id, d) => inner.addRouteStats(id, d),
      getRouteStats: (id) => inner.getRouteStats(id),
      getRaid: (w) => inner.getRaid(w),
      applyRaidBatch: (w, m, e, n) => inner.applyRaidBatch(w, m, e, n),
      update(id, change) {
        return inner.update(id, (draft) => {
          if (retryOnce) {
            retryOnce = false
            // Simulate Firestore retrying the transaction callback on a fresh draft clone.
            change(structuredClone(draft))
          }
          return change(draft)
        })
      },
    })

    server = await testServer({}, wrap)
    const { token, id } = await server.createPlayer('Retry', 'fire')
    const g1 = genomeFor('fire', 'epic', 1)
    const g2 = genomeFor('water', 'rare', 2)
    const g3 = genomeFor('wood', 'common', 3)
    await server.edit(id, (save) => {
      addMonster(save, 'm1', g1, 10)
      addMonster(save, 'm2', g2, 10)
      addMonster(save, 'm3', g3, 10)
    })

    // Transaction retry on single release grants shards only once.
    retryOnce = true
    const first = await server.call('POST', '/api/monsters/m1/release', token)
    expect(first.status).toBe(200)
    expect(first.body.player.shards.fire).toBe(9) // epic 8 + 1

    // Sequential resend returns 404 and adds nothing.
    const second = await server.call('POST', '/api/monsters/m1/release', token)
    expect(second).toMatchObject({ status: 404, body: { error: 'not_found' } })
    expect((await server.call('GET', '/api/me', token)).body.player.shards.fire).toBe(9)

    // Concurrent single releases: exactly one succeeds, shards added once.
    const [c1, c2] = await Promise.all([
      server.call('POST', '/api/monsters/m2/release', token),
      server.call('POST', '/api/monsters/m2/release', token),
    ])
    expect([c1.status, c2.status].sort()).toEqual([200, 404])
    expect((await server.call('GET', '/api/me', token)).body.player.shards.water).toBe(4) // rare 3 + 1

    // Concurrent batch releases: exactly one succeeds, shards added once.
    const [b1, b2] = await Promise.all([
      server.call('POST', '/api/monsters/release', token, { ids: ['m3'] }),
      server.call('POST', '/api/monsters/release', token, { ids: ['m3'] }),
    ])
    expect([b1.status, b2.status].sort()).toEqual([200, 404])
    expect((await server.call('GET', '/api/me', token)).body.player.shards.wood).toBe(2) // common 1 + 1
  })

  it('keeps batch release atomic (all-or-nothing) and enforces the 20-monster limit', async () => {
    server = await testServer()
    const { token, id, player } = await server.createPlayer('Batch', 'fire')
    const starterId = player.party[0]!

    await server.edit(id, (save) => {
      for (let i = 0; i < 22; i++) {
        addMonster(save, `b-${i}`, genomeFor(i % 2 === 0 ? 'fire' : 'water', 'common', i % 8), 5)
      }
      addMonster(save, 'b-locked', genomeFor('electric', 'rare', 1), 10, true)
      addMonster(save, 'b-preset', genomeFor('wood', 'rare', 2), 10)
      save.presets[1] = { name: 'Saved', ids: ['b-preset'] }
    })

    const before = (await server.call('GET', '/api/me', token)).body.player

    // Validation limits: empty, >20, duplicate.
    expect((await server.call('POST', '/api/monsters/release', token, { ids: [] })).body.error).toBe('bad_request')
    expect((await server.call('POST', '/api/monsters/release', token, { ids: Array.from({ length: 21 }, (_, i) => `b-${i}`) })).body.error).toBe('bad_request')
    expect((await server.call('POST', '/api/monsters/release', token, { ids: ['b-0', 'b-0'] })).body.error).toBe('bad_request')

    // Atomic failures: if ANY target is blocked or missing, NOTHING changes.
    expect(await server.call('POST', '/api/monsters/release', token, { ids: ['b-0', 'b-locked'] })).toMatchObject({ status: 400, body: { error: 'monster_locked' } })
    expect(await server.call('POST', '/api/monsters/release', token, { ids: ['b-0', starterId] })).toMatchObject({ status: 400, body: { error: 'in_party' } })
    expect(await server.call('POST', '/api/monsters/release', token, { ids: ['b-0', 'b-preset'] })).toMatchObject({ status: 400, body: { error: 'in_preset' } })
    expect(await server.call('POST', '/api/monsters/release', token, { ids: ['b-0', 'no-such-id'] })).toMatchObject({ status: 404, body: { error: 'not_found' } })

    const afterFailures = (await server.call('GET', '/api/me', token)).body.player
    expect(afterFailures).toEqual(before)

    // Valid batch of 20 succeeds atomically and preserves dex.
    const twenty = Array.from({ length: 20 }, (_, i) => `b-${i}`)
    const ok = await server.call('POST', '/api/monsters/release', token, { ids: twenty })
    expect(ok.status).toBe(200)
    expect(ok.body.released).toBe(20)
    expect(ok.body.shards).toEqual({ fire: 10, water: 10, electric: 0, wood: 0 })
    expect(ok.body.player.shards).toEqual({ fire: 10, water: 10, electric: 0, wood: 0 })
    for (const releasedId of twenty) expect(ok.body.player.monsters[releasedId]).toBeUndefined()
    expect(ok.body.player.families).toEqual(before.families)
  })

  it('handles party presets: save, rename, apply, missing members, battle lock, and PvP using current party', async () => {
    server = await testServer()
    const alice = await server.createPlayer('Alice', 'fire')
    const bob = await server.createPlayer('Bob', 'water')
    const starterId = alice.player.party[0]!

    const gWater = genomeFor('water', 'rare', 5)
    const gWood = genomeFor('wood', 'epic', 6)
    await server.edit(alice.id, (save) => {
      addMonster(save, 'm-water', gWater, 12)
      addMonster(save, 'm-wood', gWood, 18)
    })

    // Save preset 0 with starter, rename it.
    expect((await server.call('POST', '/api/presets/0/save', alice.token)).status).toBe(200)
    expect((await server.call('POST', '/api/presets/0/rename', alice.token, { name: 'Fire Lead' })).status).toBe(200)

    // Switch party to [m-water, m-wood], save as preset 1.
    await server.call('POST', '/api/party', alice.token, { ids: ['m-water', 'm-wood'] })
    const saved1 = await server.call('POST', '/api/presets/1/save', alice.token, { name: 'AquaWood' })
    expect(saved1.status).toBe(200)
    expect(saved1.body.player.presets[1]).toEqual({ name: 'AquaWood', ids: ['m-water', 'm-wood'] })

    // Invalid preset slot / empty preset apply.
    expect((await server.call('POST', '/api/presets/3/save', alice.token)).body.error).toBe('bad_request')
    expect((await server.call('POST', '/api/presets/2/apply', alice.token)).body.error).toBe('preset_empty')

    // Missing members: partial missing skips gone IDs and cleans preset; all missing fails with preset_empty without breaking party.
    await server.edit(alice.id, (save) => {
      save.presets[2] = { name: 'Partial', ids: ['m-wood', 'gone-1'] }
      save.presets[0] = { name: 'AllGone', ids: ['gone-2'] }
    })
    const partial = await server.call('POST', '/api/presets/2/apply', alice.token)
    expect(partial.status).toBe(200)
    expect(partial.body.missing).toBe(1)
    expect(partial.body.player.party).toEqual(['m-wood'])
    expect(partial.body.player.presets[2].ids).toEqual(['m-wood'])

    const allGone = await server.call('POST', '/api/presets/0/apply', alice.token)
    expect(allGone).toMatchObject({ status: 400, body: { error: 'preset_empty' } })
    expect((await server.call('GET', '/api/me', alice.token)).body.player.party).toEqual(['m-wood'])

    // Apply preset 1 ([m-water, m-wood]) -> PvP match must use that current party, and preset apply is blocked mid-battle.
    const applied = await server.call('POST', '/api/presets/1/apply', alice.token)
    expect(applied.status).toBe(200)
    expect(applied.body.missing).toBe(0)
    expect(applied.body.player.party).toEqual(['m-water', 'm-wood'])

    const wsA = await server.connect(alice.token)
    const wsB = await server.connect(bob.token)
    await wsA.next('ready')
    await wsB.next('ready')
    wsA.send({ type: 'pvp.create' })
    const { code } = await wsA.next('pvp.waiting')
    wsB.send({ type: 'pvp.join', code: code! })
    const viewA = (await wsA.next('battle.state')).view
    expect(viewA.you.party.map((m) => m.id)).toEqual(['m-water', 'm-wood'])

    // Mid-battle mutations (preset apply, lock, batch release) must return 409 in_battle.
    const blocked = await Promise.all([
      server.call('POST', '/api/presets/2/apply', alice.token),
      server.call('POST', '/api/presets/2/save', alice.token),
      server.call('POST', `/api/monsters/${starterId}/lock`, alice.token, { locked: true }),
      server.call('POST', '/api/monsters/release', alice.token, { ids: [starterId] }),
    ])
    expect(blocked.map((r) => [r.status, r.body.error])).toEqual(Array(4).fill([409, 'in_battle']))
  })

  it('upgrades legacy saves on disk and preserves locked, shards, and presets across backup card restore', async () => {
    server = await testServer()
    const { token, id, player } = await server.createPlayer('Legacy', 'wood')
    const starterId = player.party[0]!

    // Write a legacy save file without shards, presets, or locked.
    const raw = (await server.store.get(id))!
    const legacy = structuredClone(raw) as unknown as Record<string, unknown>
    delete legacy.shards
    delete legacy.presets
    await writeFile(join(server.dataDir, `${id}.json`), JSON.stringify(legacy))

    const loaded = await server.call('GET', '/api/me', token)
    expect(loaded.status).toBe(200)
    expect(loaded.body.player.shards).toEqual({ fire: 0, water: 0, electric: 0, wood: 0 })
    expect(loaded.body.player.presets).toHaveLength(3)

    // Add locked monster, shards, and named preset, then backup & restore.
    await server.edit(id, (save) => {
      addMonster(save, 'extra', genomeFor('fire', 'epic', 1), 15)
    })
    await server.call('POST', `/api/monsters/${starterId}/lock`, token, { locked: true })
    await server.call('POST', '/api/presets/0/save', token, { name: 'Main' })
    await server.call('POST', '/api/monsters/extra/release', token)

    const { card, player: beforeBackup } = (await server.call('POST', '/api/backup', token)).body as BackupResponse
    expect(beforeBackup.monsters[starterId]!.locked).toBe(true)
    expect(beforeBackup.shards.fire).toBe(9)
    expect(beforeBackup.presets[0]).toEqual({ name: 'Main', ids: [starterId] })

    const secret = randomBytes(32).toString('base64url')
    const restored = (await server.call('POST', '/api/restore', undefined, { card, secret })).body as RestoreResponse
    expect(restored.player.monsters[starterId]!.locked).toBe(true)
    expect(restored.player.shards).toEqual(beforeBackup.shards)
    expect(restored.player.presets).toEqual(beforeBackup.presets)
  })
})
