import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  EVENT_SLOT_MS,
  FAMILIES_PER_ELEMENT,
  familyKeyOf,
  isEventGenome,
  statsOf,
  type BattleView,
  type GameEvent,
} from '../../shared/src/index.ts'
import { writeKey } from '../../scripts/event.ts'
import { generateEventKey, parseSigningKey, signEventToken, slotOf } from '../src/events.ts'
import { FirestoreStore } from '../src/store/firestore.ts'
import { testServer, type Client } from './helpers.ts'

const key = generateEventKey(1)
const signing = parseSigningKey(key.privateKey)
const NOW = Date.UTC(2026, 6, 1, 4)

let server: Awaited<ReturnType<typeof testServer>> | undefined
let clock = NOW
afterEach(async () => {
  await server?.stop()
  server = undefined
  clock = NOW
})

const gameEvent = (change: Partial<GameEvent> = {}): GameEvent => ({
  eventId: '00112233445566aa',
  name: { 'zh-TW': '燈會', en: 'Lantern Fair', ja: '灯籠まつり' },
  startsAt: NOW - 3_600_000,
  endsAt: NOW + 3_600_000,
  limit: 1,
  level: 2,
  spawns: [{ element: 'fire', family: FAMILIES_PER_ELEMENT, weight: 1 }],
  disabled: false,
  rotating: false,
  createdAt: NOW,
  ...change,
})

async function start(publicKeys = key.publicKey) {
  server = await testServer({ eventPublicKeys: publicKeys, now: () => clock })
  return server
}

const peek = (body: object, token?: string) => server!.call('POST', '/api/event/peek', token, body)

async function enter(client: Client, pass: string): Promise<BattleView> {
  client.send({ type: 'battle.start', source: { type: 'event', pass } })
  return (await client.next('battle.state')).view
}

async function play(client: Client, view: BattleView, action: 'run' | 'tackle' | 'capsule') {
  let current = view
  while (current.phase !== 'over') {
    client.send({
      type: 'battle.action',
      battleId: current.battleId,
      turn: current.turn,
      action: action === 'tackle' ? { type: 'move', move: 'tackle' } : { type: action },
    })
    current = (await client.next('battle.turn')).view
  }
  return client.next('battle.end')
}

/** A player strong enough to knock out a level 2 event monster. */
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

describe('event QR tokens', () => {
  it('stays short and refuses anything altered, unknown or retired', async () => {
    const other = generateEventKey(2)
    await (await start(`${key.publicKey},${other.publicKey}:off`)).store.putEvent(gameEvent())
    const token = signEventToken(signing, gameEvent().eventId)
    expect(token.length).toBeLessThanOrEqual(150)
    expect(signEventToken(signing, gameEvent().eventId, slotOf(NOW)).length).toBeLessThanOrEqual(150)
    expect((await peek({ token })).body).toMatchObject({ name: gameEvent().name, limit: 1, remaining: null, sure: false })

    const flipped = [3, 12, token.length - 1].map((at) => token.slice(0, at) + (token[at] === 'A' ? 'B' : 'A') + token.slice(at + 1))
    const forged = signEventToken(parseSigningKey(generateEventKey(1).privateKey), gameEvent().eventId)
    const retired = signEventToken(parseSigningKey(other.privateKey), gameEvent().eventId)
    const unlisted = signEventToken(signing, 'ffffffffffffffff')
    for (const bad of [...flipped, forged, retired, unlisted, token.slice(1), 'x'.repeat(2000)]) {
      expect((await peek({ token: bad })).body).toEqual({ error: 'event_invalid' })
    }
  })

  it('says why an event cannot be played', async () => {
    const { store } = await start()
    const token = signEventToken(signing, gameEvent().eventId)
    const cases: Array<[Partial<GameEvent>, string]> = [
      [{ startsAt: NOW + 1 }, 'event_not_started'],
      [{ endsAt: NOW }, 'event_ended'],
      [{ disabled: true }, 'event_disabled'],
    ]
    for (const [change, error] of cases) {
      await store.putEvent(gameEvent(change))
      expect((await peek({ token })).body).toEqual({ error })
    }
  })

  it('expires a rotating code after one slot either way, while its pass lasts long enough to make a character', async () => {
    const { store } = await start()
    await store.putEvent(gameEvent({ rotating: true }))
    const at = (offset: number) => signEventToken(signing, gameEvent().eventId, slotOf(NOW) + offset)

    expect((await peek({ token: signEventToken(signing, gameEvent().eventId) })).body.error).toBe('event_invalid')
    for (const offset of [-1, 0, 1]) expect((await peek({ token: at(offset) })).status).toBe(200)
    for (const offset of [-2, 2]) expect((await peek({ token: at(offset) })).body.error).toBe('event_expired')

    const { pass } = (await peek({ token: at(0) })).body
    clock += EVENT_SLOT_MS * 10
    expect((await peek({ token: at(0) })).body.error).toBe('event_expired')
    expect((await peek({ pass })).status).toBe(200)
    clock += 10 * 60_000
    expect((await peek({ pass })).body.error).toBe('event_expired')
  })
})

describe('event battles', () => {
  it('charges only captures, never running, and stops at the limit', async () => {
    const { store } = await start()
    await store.putEvent(gameEvent())
    const me = await visitor()
    await server!.edit(me.id, (save) => {
      save.items.capsulePlus = 50
    })
    const { pass } = (await peek({ token: signEventToken(signing, gameEvent().eventId) }, me.token)).body

    const view = await enter(me.client, pass)
    expect(view.kind).toBe('wild')
    expect(isEventGenome(view.foe.active.genome)).toBe(true)
    let end = await play(me.client, view, 'run')
    expect(end.player).not.toHaveProperty('events')
    expect((await store.get(me.id))!.events[gameEvent().eventId]).toMatchObject({ captures: 0, misses: 0 })

    await server!.edit(me.id, (save) => {
      save.events[gameEvent().eventId]!.misses = 3
    })
    end = await play(me.client, await enter(me.client, pass), 'capsule')
    expect(end.result).toBe('caught')
    const caught = end.player.monsters[end.rewards.caught!]!
    expect(familyKeyOf(caught.genome)).toBe(`fire-${FAMILIES_PER_ELEMENT}`)

    expect((await peek({ pass }, me.token)).body.error).toBe('event_used_up')
    me.client.send({ type: 'battle.start', source: { type: 'event', pass } })
    expect((await me.client.next('error')).code).toBe('event_used_up')
    expect(await store.getEventStats(gameEvent().eventId)).toEqual({ scans: 1, participants: 1, captures: 1 })
  })

  it('makes the capsule certain after three misses and takes back a lent one', async () => {
    const { store } = await start()
    await store.putEvent(gameEvent({ level: 50 }))
    const me = await visitor()
    await server!.edit(me.id, (save) => {
      save.items.capsule = 0
      save.items.capsulePlus = 0
      save.events[gameEvent().eventId] = { captures: 0, misses: 3, endsAt: gameEvent().endsAt }
    })
    const { body } = await peek({ token: signEventToken(signing, gameEvent().eventId) }, me.token)
    expect(body).toMatchObject({ sure: true, remaining: 1 })
    const end = await play(me.client, await enter(me.client, body.pass), 'capsule')
    expect(end.result).toBe('caught')
    expect(end.player.items.capsule).toBe(0)
  })

  it('counts a fought but uncaught battle as a miss', async () => {
    const { store } = await start()
    await store.putEvent(gameEvent())
    const me = await visitor()
    const { pass } = (await peek({ token: signEventToken(signing, gameEvent().eventId) }, me.token)).body
    const end = await play(me.client, await enter(me.client, pass), 'tackle')
    expect(end.result).toBe('win')
    expect((await store.get(me.id))!.events[gameEvent().eventId]).toMatchObject({ captures: 0, misses: 1 })
  })

  it('refuses a second device while a battle is open, and an event switched off after the pass', async () => {
    const { store } = await start()
    await store.putEvent(gameEvent())
    const me = await visitor()
    const { pass } = (await peek({ token: signEventToken(signing, gameEvent().eventId) }, me.token)).body
    await enter(me.client, pass)
    const second = await server!.connect(me.token)
    await second.next('ready')
    second.send({ type: 'battle.start', source: { type: 'event', pass } })
    expect((await second.next('error')).code).toBe('busy')

    await store.putEvent(gameEvent({ disabled: true }))
    const other = await visitor()
    other.client.send({ type: 'battle.start', source: { type: 'event', pass } })
    expect((await other.client.next('error')).code).toBe('event_disabled')
  })
})

describe('FirestoreStore events', () => {
  it('keeps events and totals in their own collections', async () => {
    const docs = new Map<string, Record<string, unknown>>()
    const collection = (name: string) => ({
      doc: (id: string) => ({
        set: async (data: Record<string, unknown>) => void docs.set(`${name}/${id}`, data),
        get: async () => ({ data: () => docs.get(`${name}/${id}`) }),
      }),
      get: async () => ({ docs: [...docs].filter(([key]) => key.startsWith(`${name}/`)).map(([, value]) => ({ data: () => value })) }),
    })
    const firestore = new FirestoreStore({ collection } as never)
    await firestore.putEvent(gameEvent())
    expect(await firestore.getEvent(gameEvent().eventId)).toEqual(gameEvent())
    expect(await firestore.listEvents()).toEqual([gameEvent()])
    expect(await firestore.getEvent('../escape')).toBeNull()
    await firestore.addEventStats(gameEvent().eventId, { scans: 1 })
    expect([...docs.keys()]).toEqual([`events/${gameEvent().eventId}`, `eventStats/${gameEvent().eventId}`])
  })
})

describe('event keys', () => {
  it('writes an owner-only private key outside the repository and never repeats it in errors', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qrm-key-'))
    try {
      const file = join(dir, 'key')
      const publicKey = await writeKey(file, 7)
      expect(publicKey.startsWith('7:')).toBe(true)
      expect((await stat(file)).mode & 0o777).toBe(0o600)
      const secret = (await readFile(file, 'utf8')).trim()
      expect(parseSigningKey(secret).kid).toBe(7)
      await expect(writeKey(file, 7)).rejects.toThrow()
      await expect(writeKey('server/key', 7)).rejects.toThrow(/outside the repository/)
      expect(() => parseSigningKey(secret.slice(0, -4))).toThrow(/^EVENT_SIGNING_KEY is not a key written by/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
