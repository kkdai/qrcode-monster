import { randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { STARTERS, type BackupResponse, type PublicPlayer, type RestoreResponse } from '../../shared/src/index.ts'
import type { Store } from '../src/store/types.ts'
import { testServer } from './helpers.ts'

const newSecret = () => randomBytes(32).toString('base64url')

function expectNoHashes(player: PublicPlayer) {
  expect(player).not.toHaveProperty('tokenHash')
  expect(player).not.toHaveProperty('backupHash')
}

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

describe('backup and restore', () => {
  it('restores the full save, invalidates the old token, and closes the old socket with 4000', async () => {
    server = await testServer()
    const { token: oldToken, id, player: created } = await server.createPlayer('Mina', 'water')
    expect(created.hasBackup).toBe(false)
    expectNoHashes(created)

    // Add progress to verify everything comes back intact.
    await server.edit(id, (save) => {
      save.coins = 777
      Object.assign(save.items, { potion: 9, capsule: 12 })
      save.trainersBeaten = ['rookie']
      save.pvp = { wins: 3, losses: 1 }
      save.scans[STARTERS.fire] = { caught: true, lastDay: '2026-12-24' }
    })

    const oldSocket = await server.connect(oldToken)
    const oldReady = await oldSocket.next('ready')
    expectNoHashes(oldReady.player)
    expect(oldReady.player.hasBackup).toBe(false)

    const made = await server.call('POST', '/api/backup', oldToken)
    expect(made.status).toBe(200)
    const { card, player: backed } = made.body as BackupResponse
    expect(card).toMatch(new RegExp(`^${id}\\.[A-Za-z0-9_-]{43}$`))
    expect(backed.hasBackup).toBe(true)
    expectNoHashes(backed)

    const closed = oldSocket.closeCode
    const secret = newSecret()
    const restored = await server.call('POST', '/api/restore', undefined, { card, secret })
    expect(restored.status).toBe(200)
    const { token: newToken, player: after } = restored.body as RestoreResponse
    expect(newToken).toBe(`${id}.${secret}`)
    expect(after.hasBackup).toBe(false)
    expectNoHashes(after)
    expect(after).toEqual({ ...backed, hasBackup: false })
    expect(await closed).toBe(4000)

    // Old token no longer works for REST or WebSocket.
    expect((await server.call('GET', '/api/me', oldToken)).status).toBe(401)
    const retryOldWs = await server.connect(oldToken)
    expect((await retryOldWs.next('error')).code).toBe('unauthorized')

    // New token works for both REST and WebSocket.
    const me = await server.call('GET', '/api/me', newToken)
    expect(me.status).toBe(200)
    expect(me.body.player).toEqual(after)
    const newSocket = await server.connect(newToken)
    const newReady = await newSocket.next('ready')
    expect(newReady.player).toEqual(after)
    expectNoHashes(newReady.player)
  })

  it('is single-use, allows idempotent retry with the same secret, and rejects another secret', async () => {
    server = await testServer()
    const { token } = await server.createPlayer('Koa', 'wood')
    const { card } = (await server.call('POST', '/api/backup', token)).body as BackupResponse

    const secret = newSecret()
    const first = await server.call('POST', '/api/restore', undefined, { card, secret })
    expect(first.status).toBe(200)

    // Resending with the exact same secret succeeds (response-loss recovery).
    const sameRetry = await server.call('POST', '/api/restore', undefined, { card, secret })
    expect(sameRetry.status).toBe(200)
    expect(sameRetry.body).toEqual(first.body)

    // Reusing the same card with a different secret is refused.
    const otherRetry = await server.call('POST', '/api/restore', undefined, { card, secret: newSecret() })
    expect(otherRetry.status).toBe(400)
    expect(otherRetry.body).toEqual({ error: 'backup_invalid' })
  })

  it('invalidates the previous card as soon as a new one is made', async () => {
    server = await testServer()
    const { token } = await server.createPlayer('Ren', 'fire')
    const first = (await server.call('POST', '/api/backup', token)).body as BackupResponse
    const second = (await server.call('POST', '/api/backup', token)).body as BackupResponse
    expect(second.card).not.toBe(first.card)

    const stale = await server.call('POST', '/api/restore', undefined, { card: first.card, secret: newSecret() })
    expect(stale.status).toBe(400)
    expect(stale.body).toEqual({ error: 'backup_invalid' })

    const fresh = await server.call('POST', '/api/restore', undefined, { card: second.card, secret: newSecret() })
    expect(fresh.status).toBe(200)
  })

  it('returns backup_invalid uniformly for unknown players, missing backups, wrong codes, and bad formats, and rate limits per IP', async () => {
    server = await testServer({ restorePerHour: 6 })
    const { id, token } = await server.createPlayer('Tia', 'water')
    const validSecret = newSecret()

    // Player exists but has no backup yet.
    const noBackup = await server.call('POST', '/api/restore', undefined, { card: `${id}.${newSecret()}`, secret: validSecret })
    expect(noBackup.body).toEqual({ error: 'backup_invalid' })

    // Non-existent player with valid format.
    const missingPlayer = await server.call('POST', '/api/restore', undefined, {
      card: `${'0'.repeat(32)}.${newSecret()}`,
      secret: validSecret,
    })
    expect(missingPlayer.body).toEqual({ error: 'backup_invalid' })

    // Wrong code for a player that has a backup.
    await server.call('POST', '/api/backup', token)
    const wrongCode = await server.call('POST', '/api/restore', undefined, { card: `${id}.${newSecret()}`, secret: validSecret })
    expect(wrongCode.body).toEqual({ error: 'backup_invalid' })

    // Malformed card format and malformed secret format.
    const badCard = await server.call('POST', '/api/restore', undefined, { card: '../../etc/passwd.short', secret: validSecret })
    expect(badCard.body).toEqual({ error: 'backup_invalid' })
    const badSecret = await server.call('POST', '/api/restore', undefined, { card: `${id}.${newSecret()}`, secret: 'too-short' })
    expect(badSecret.body).toEqual({ error: 'bad_request' })

    // 6th call succeeds (or fails validation) within limit, 7th hits the independent per-IP restore limiter.
    await server.call('POST', '/api/restore', undefined, { card: 'bad', secret: validSecret })
    const limited = await server.call('POST', '/api/restore', undefined, { card: 'bad', secret: validSecret })
    expect(limited).toMatchObject({ status: 429, body: { error: 'rate_limited' } })

    // Other endpoints are unaffected by the restore limiter.
    expect((await server.call('GET', '/api/me', token)).status).toBe(200)
  })

  it('closes an old socket that passed auth right before a restore happened', async () => {
    let pauseNextGet = false
    let hitPause!: () => void
    let releasePause!: () => void
    const paused = new Promise<void>((done) => (hitPause = done))
    const released = new Promise<void>((done) => (releasePause = done))

    const wrap = (inner: Store): Store => ({
      create: (p) => inner.create(p),
      update: (id, change) => inner.update(id, change),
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
      async get(id) {
        const result = await inner.get(id)
        if (pauseNextGet) {
          pauseNextGet = false
          hitPause()
          await released
        }
        return result
      },
    })

    server = await testServer({}, wrap)
    const { token: oldToken } = await server.createPlayer('Race', 'fire')
    const { card } = (await server.call('POST', '/api/backup', oldToken)).body as BackupResponse

    // Pause right after authenticate() reads the save, before hub.attach() completes.
    pauseNextGet = true
    const oldWs = await server.connect(oldToken)
    const oldClosed = oldWs.closeCode
    await paused

    // While the old socket is between auth and attach, restore on a new device and connect it.
    const { token: newToken } = (await server.call('POST', '/api/restore', undefined, { card, secret: newSecret() }))
      .body as RestoreResponse
    const newWs = await server.connect(newToken)
    await newWs.next('ready')

    // Let the stale old auth proceed into attach: it must be closed with 4000 and never kick the new socket.
    releasePause()
    expect(await oldClosed).toBe(4000)
    expect(oldWs.log.some((m) => m.type === 'ready')).toBe(false)

    // Verify the new socket is still alive and functional.
    newWs.send({ type: 'pvp.create' })
    expect((await newWs.next('pvp.waiting')).code).toMatch(/^[A-Z0-9]{5}$/)
  })

  it('continues an ongoing battle on the new device after restoring mid-battle', async () => {
    server = await testServer()
    const { token: oldToken } = await server.createPlayer('Mid', 'fire')
    const { card } = (await server.call('POST', '/api/backup', oldToken)).body as BackupResponse

    const oldWs = await server.connect(oldToken)
    await oldWs.next('ready')
    oldWs.send({ type: 'battle.start', source: { type: 'grass' } })
    const initial = (await oldWs.next('battle.state')).view

    const oldClosed = oldWs.closeCode
    const { token: newToken } = (await server.call('POST', '/api/restore', undefined, { card, secret: newSecret() }))
      .body as RestoreResponse
    expect(await oldClosed).toBe(4000)

    const newWs = await server.connect(newToken)
    const ready = await newWs.next('ready')
    expect(ready.battleId).toBe(initial.battleId)
    const resumed = (await newWs.next('battle.state')).view
    expect(resumed.battleId).toBe(initial.battleId)

    // Finish the battle on the new device.
    newWs.send({ type: 'battle.action', battleId: resumed.battleId, turn: resumed.turn, action: { type: 'run' } })
    expect((await newWs.next('battle.end')).result).toBe('run')
  })

  it('handles legacy saves without backupHash cleanly', async () => {
    server = await testServer()
    const { token, id } = await server.createPlayer('Old', 'wood')
    // Ensure backupHash is absent on disk, matching saves written before backup existed.
    const saved = (await server.store.get(id))!
    expect(Object.hasOwn(saved, 'backupHash')).toBe(false)

    const me = await server.call('GET', '/api/me', token)
    expect(me.status).toBe(200)
    expect(me.body.player.hasBackup).toBe(false)
    expectNoHashes(me.body.player)
  })
})
