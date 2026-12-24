import { mkdtemp, rm } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EVENT_EXTEND_MS, type GameEvent } from '../../shared/src/index.ts'
import { renderPng } from '../../scripts/event.ts'
import { decodeQr, startAdmin } from '../../scripts/admin/server.ts'
import { generateEventKey, parsePublicKeys, parseSigningKey, readEventToken, slotOf } from '../src/events.ts'
import { newPlayer } from '../src/game.ts'
import { FileStore } from '../src/store/file.ts'

const HOUR = 3_600_000
const NOW = Date.parse('2026-05-01T12:00:00+08:00')
const PLAYER_ID = 'ab'.repeat(16)
const PLAYER_NAME = '不該出現的玩家'
const key = generateEventKey(3)
const signing = parseSigningKey(key.privateKey)

const event = (id: string, change: Partial<GameEvent> = {}): GameEvent => ({
  eventId: id.repeat(16),
  name: { 'zh-TW': '市集', en: 'Market', ja: '市場' },
  startsAt: NOW - HOUR,
  endsAt: NOW + HOUR,
  limit: 1,
  level: 10,
  spawns: [{ element: 'fire', family: 16, weight: 1 }],
  disabled: false,
  rotating: false,
  createdAt: NOW - HOUR,
  ...change,
})

const draft = {
  zh: '新市集',
  en: 'New market',
  ja: '新しい市場',
  start: '2026-05-02T10:00',
  end: '2026-05-02T18:00',
  level: '10',
  limit: '1',
  spawns: [{ element: 'water', family: 2, weight: 1 }],
}

let dir: string
let store: FileStore
const running: Array<{ close(): Promise<void> }> = []

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'qrm-admin-'))
  store = new FileStore(dir)
  await store.create(newPlayer({ id: PLAYER_ID, name: PLAYER_NAME, tokenHash: 'secret-hash', starter: 'fire', monsterId: 'm', now: NOW }))
  await store.putEvent(event('a'))
})

afterEach(async () => {
  await Promise.all(running.splice(0).map((admin) => admin.close()))
  await rm(dir, { recursive: true, force: true })
})

async function start(project: string | null = null) {
  const admin = await startAdmin({ store, signing, origin: 'https://game.example', project, now: () => NOW })
  running.push(admin)
  const call = async (path: string, body?: object, headers: Record<string, string> = {}) => {
    const response = await fetch(`${admin.base}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${admin.token}`, ...(body ? { 'content-type': 'application/json', origin: admin.base } : {}), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    return { status: response.status, headers: response.headers, text: await response.text() }
  }
  return { admin, call }
}

/** `fetch` will not send a Host of our choosing. */
const statusFor = (base: string, headers: Record<string, string>) =>
  new Promise<number>((done, fail) => {
    request(`${base}/api/events`, { headers }, (response) => done(response.resume().statusCode!)).on('error', fail).end()
  })

describe('admin page server', () => {
  it('listens on loopback only and hands out a new token each time, in the fragment', async () => {
    const first = await start()
    const second = await start()
    expect(first.admin.url).toBe(`${first.admin.base}/#${first.admin.token}`)
    expect(first.admin.base).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    expect(first.admin.token).not.toBe(second.admin.token)
  })

  it('refuses requests without the token, from another host or from another page', async () => {
    const { admin, call } = await start()
    expect((await call('/api/events', undefined, { authorization: '' })).status).toBe(401)
    expect((await call('/api/events', undefined, { authorization: `Bearer ${'x'.repeat(43)}` })).status).toBe(401)
    expect(await statusFor(admin.base, { authorization: `Bearer ${admin.token}`, host: 'rebound.example' })).toBe(421)
    const foreign = await call('/api/events', draft, { origin: 'https://evil.example' })
    expect(foreign.status).toBe(403)
    expect(foreign.headers.get('access-control-allow-origin')).toBeNull()
    expect((await call('/api/events', draft, { origin: '' })).status).toBe(403)
    expect((await call('/api/events', draft, { 'content-type': 'text/plain' })).status).toBe(415)
    expect(await store.listEvents()).toHaveLength(1)
  })

  it('never shows a player or the private key', async () => {
    await store.addEventStats('a'.repeat(16), { scans: 3, participants: 2, captures: 1 })
    const { call } = await start()
    await call('/api/events/' + 'a'.repeat(16) + '/qr', { format: 'svg' })
    const paths = ['/', '/app.js', '/api/meta', '/api/events', '/api/routes', '/api/log', `/api/players/${PLAYER_ID}`, `/${PLAYER_ID}.json`]
    const seen = (await Promise.all(paths.map((path) => call(path)))).map((reply) => reply.text).join('\n')
    for (const secret of [PLAYER_ID, PLAYER_NAME, 'secret-hash', key.privateKey.split(':')[1]!]) expect(seen).not.toContain(secret)
    expect(JSON.parse((await call('/api/events')).text)[0].stats).toEqual({ scans: 3, participants: 2, captures: 1 })
  })

  it('creates an event and signs its QR for the game address', async () => {
    const { call } = await start()
    const made = await call('/api/events', draft)
    expect(made.status).toBe(201)
    const { eventId } = JSON.parse(made.text)
    const svg = await call(`/api/events/${eventId}/qr`, { format: 'svg' })
    expect(svg.headers.get('content-type')).toBe('image/svg+xml')
    expect((await store.getEvent(eventId))?.startsAt).toBe(Date.parse('2026-05-02T10:00:00+08:00'))
  })

  it('names the field that is wrong', async () => {
    const { call } = await start()
    const problem = async (change: object) => JSON.parse((await call('/api/check', { ...draft, ...change })).text)
    expect(await problem({ end: '2026-05-01T00:00' })).toMatchObject({ field: 'end' })
    expect(await problem({ en: '' })).toMatchObject({ field: 'name-en' })
    expect(await problem({ limit: '0' })).toMatchObject({ field: 'limit' })
    expect(await problem({ spawns: [] })).toMatchObject({ field: 'spawns' })
    expect(await problem({})).toEqual({})
  })

  it('only lets a started event be disabled or run longer', async () => {
    const { call } = await start()
    const path = `/api/events/${'a'.repeat(16)}`
    expect((await call(path, draft)).status).toBe(409)
    expect((await call(path, { limit: '50', end: '2026-05-03T00:00' })).status).toBe(409)
    expect((await call(path, { end: '2026-05-01T12:30' })).status).toBe(400)
    expect(await store.getEvent('a'.repeat(16))).toEqual(event('a'))
    expect((await call(path, { end: '2026-05-03T00:00' })).status).toBe(200)
    expect((await call(`${path}/disable`, {})).status).toBe(200)
    expect(await store.getEvent('a'.repeat(16))).toEqual(event('a', { endsAt: Date.parse('2026-05-03T00:00:00+08:00'), disabled: true }))
  })

  it('will not revive an event after player records of it may be gone', async () => {
    await store.putEvent(event('b', { startsAt: NOW - EVENT_EXTEND_MS - 2 * HOUR, endsAt: NOW - EVENT_EXTEND_MS }))
    const { call } = await start()
    expect((await call(`/api/events/${'b'.repeat(16)}`, { end: '2026-06-01T00:00' })).status).toBe(409)
  })

  it('asks for the project name before changing live data', async () => {
    const { call } = await start('demo-project')
    const path = `/api/events/${'a'.repeat(16)}/disable`
    expect((await call(path, {})).status).toBe(428)
    expect((await call('/api/events', draft)).status).toBe(428)
    expect((await store.getEvent('a'.repeat(16)))?.disabled).toBe(false)
    expect(await store.listAdminLog(100)).toEqual([])
    expect((await call(path, { confirm: 'demo-project' })).status).toBe(200)
  })

  it('logs what was done, newest first, without keys or tokens', async () => {
    const { admin, call } = await start()
    const path = `/api/events/${'a'.repeat(16)}`
    const png = await call(`${path}/qr`, { format: 'png' })
    expect(png.status).toBe(200)
    await call(`${path}/disable`, {})
    const log = await store.listAdminLog(100)
    expect(log.map((entry) => [entry.action, entry.targetId])).toEqual(
      expect.arrayContaining([['disable-event', 'a'.repeat(16)], ['export-qr', 'a'.repeat(16)]]),
    )
    expect(log).toHaveLength(2)
    expect(JSON.stringify(log)).not.toContain(admin.token)
    expect(Object.keys(log[0]!).sort()).toEqual(['action', 'targetId', 'time'])
  })

  it('will not print a rotating code, and signs the live one for the current slot', async () => {
    await store.putEvent(event('c', { rotating: true }))
    const { call } = await start()
    const path = `/api/events/${'c'.repeat(16)}`
    expect((await call(`${path}/qr`, { format: 'png' })).status).toBe(409)
    const live = await call(`${path}/live`)
    expect(live.status).toBe(200)
    const shown = decodeQr(await renderPng(live.text))!
    expect(readEventToken(parsePublicKeys(key.publicKey), shown.split('#event=')[1]!)).toEqual({ eventId: 'c'.repeat(16), slot: slotOf(NOW) })
  })

  it('makes a route only from events that exist', async () => {
    for (const id of ['1', '2', '3', '4', '5']) await store.putEvent(event(id))
    const { call } = await start()
    const stops = ['1', '2', '3', '4', '5'].map((id) => ({ eventId: id.repeat(16), zh: `站${id}`, en: `Stop ${id}`, ja: `駅${id}` }))
    const route = { ...draft, titleZh: '達人', titleEn: 'Pro', titleJa: '達人', reward: { element: 'wood', family: 3 }, stops }
    expect((await call('/api/routes', { ...route, stops: stops.slice(0, 4) })).status).toBe(400)
    expect((await call('/api/routes', { ...route, stops: [...stops.slice(0, 4), { ...stops[0]!, eventId: 'f'.repeat(16) }] })).status).toBe(400)
    const made = await call('/api/routes', route)
    expect(made.status).toBe(201)
    const posters = JSON.parse((await call(`/api/routes/${JSON.parse(made.text).routeId}/qr`, {})).text)
    expect(posters).toHaveLength(5)
  })
})
