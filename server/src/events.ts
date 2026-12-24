import { createHmac, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, timingSafeEqual, verify, type KeyObject } from 'node:crypto'
import {
  ELEMENTS,
  EVENT_SLOT_MS,
  EVENT_SURE_AFTER,
  EVENT_TOKEN_PATTERN,
  MAX_EVENT_LIMIT,
  familyAt,
  randomGenome,
  withFamily,
  type EventPreview,
  type GameEvent,
  type Genome,
  type PlayerSave,
  type Rng,
} from '@qrm/shared'
import { GameError } from './errors.ts'
import { stampStop } from './routes.ts'
import type { Store } from './store/types.ts'

/** Signed together with the payload so a signature made for anything else never passes here. */
const DOMAIN = Buffer.from('qrm:event:v1\n')
const VERSION = 1
const HEADER = 10
const SLOT = 4
const SIGNATURE = 64
const PASS_MS = 10 * 60_000

const signed = (payload: Buffer) => Buffer.concat([DOMAIN, payload])

/** `kid:base64url` pair for the server, and the private counterpart for the issuing tool. */
export function generateEventKey(kid: number) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  return {
    publicKey: `${kid}:${publicKey.export({ type: 'spki', format: 'der' }).toString('base64url')}`,
    privateKey: `${kid}:${privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64url')}`,
  }
}

/** Errors never quote the input: it is the private key. */
export function parseSigningKey(value: string): { kid: number; key: KeyObject } {
  const [kid, data] = value.trim().split(':')
  try {
    const key = createPrivateKey({ key: Buffer.from(data!, 'base64url'), type: 'pkcs8', format: 'der' })
    if (key.asymmetricKeyType !== 'ed25519' || !isKid(Number(kid))) throw new Error()
    return { kid: Number(kid), key }
  } catch {
    throw new Error('EVENT_SIGNING_KEY is not a key written by `event.ts keygen`')
  }
}

export const isKid = (kid: number) => Number.isInteger(kid) && kid >= 0 && kid <= 255

export function parsePublicKeys(value: string): Map<number, KeyObject> {
  const keys = new Map<number, KeyObject>()
  for (const entry of value.split(',').map((part) => part.trim()).filter(Boolean)) {
    const [kid, data, state] = entry.split(':')
    if (!isKid(Number(kid)) || !data || (state !== undefined && state !== 'off')) throw new Error('EVENT_PUBLIC_KEYS is malformed')
    if (state === 'off') continue
    keys.set(Number(kid), createPublicKey({ key: Buffer.from(data, 'base64url'), type: 'spki', format: 'der' }))
  }
  return keys
}

export function signEventToken(signing: { kid: number; key: KeyObject }, eventId: string, slot?: number): string {
  const payload = Buffer.alloc(slot === undefined ? HEADER : HEADER + SLOT)
  payload[0] = VERSION
  payload[1] = signing.kid
  payload.write(eventId, 2, 'hex')
  if (slot !== undefined) payload.writeUInt32BE(slot, HEADER)
  return Buffer.concat([payload, sign(null, signed(payload), signing.key)]).toString('base64url')
}

export const slotOf = (now: number) => Math.floor(now / EVENT_SLOT_MS)

/** Throws `event_invalid` for anything not signed by a current key. */
export function readEventToken(keys: Map<number, KeyObject>, token: string): { eventId: string; slot: number | null } {
  if (!EVENT_TOKEN_PATTERN.test(token)) throw new GameError('event_invalid')
  const bytes = Buffer.from(token, 'base64url')
  // Unused trailing bits would otherwise let a changed character decode to the same bytes.
  if (bytes.toString('base64url') !== token) throw new GameError('event_invalid')
  const payload = bytes.subarray(0, bytes.length - SIGNATURE)
  const key = keys.get(payload[1]!)
  if (payload[0] !== VERSION || !key || !verify(null, signed(payload), key, bytes.subarray(payload.length))) {
    throw new GameError('event_invalid')
  }
  return {
    eventId: payload.subarray(2, HEADER).toString('hex'),
    slot: payload.length > HEADER ? payload.readUInt32BE(HEADER) : null,
  }
}

/** Why nobody can play this event right now. */
function assertOpen(event: GameEvent, now: number) {
  if (event.disabled) throw new GameError('event_disabled')
  if (now < event.startsAt) throw new GameError('event_not_started')
  if (now >= event.endsAt) throw new GameError('event_ended')
}

/** Picks a spawn by weight. Event families get the suffix no scanned QR can produce. */
export function eventGenome(event: GameEvent, rng: Rng): Genome {
  let roll = rng() * event.spawns.reduce((sum, spawn) => sum + spawn.weight, 0)
  const spawn = event.spawns.find((entry) => (roll -= entry.weight) < 0) ?? event.spawns.at(-1)!
  return withFamily(randomGenome(rng), spawn.element, spawn.family)
}

/** Rejects an event the tool should never store. */
export function assertValidEvent(event: GameEvent) {
  const names = Object.values(event.name)
  if (names.length !== 3 || names.some((name) => !name.trim() || [...name].length > 40 || /\p{C}/u.test(name))) {
    throw new Error('every name needs 1 to 40 visible characters')
  }
  if (!(event.startsAt < event.endsAt)) throw new Error('the event must start before it ends')
  if (!Number.isInteger(event.limit) || event.limit < 1 || event.limit > MAX_EVENT_LIMIT) {
    throw new Error(`limit must be 1 to ${MAX_EVENT_LIMIT}`)
  }
  if (!Number.isInteger(event.level) || event.level < 2 || event.level > 50) throw new Error('level must be 2 to 50')
  if (event.spawns.length === 0) throw new Error('at least one spawn is needed')
  for (const { element, family, weight } of event.spawns) {
    if (!(weight > 0) || !Number.isFinite(weight)) throw new Error('spawn weights must be positive')
    if (!ELEMENTS.includes(element) || !Number.isInteger(family) || familyAt(element, family) === undefined) {
      throw new Error(`no such family: ${element}-${family}`)
    }
  }
}

/** Turns QR tokens into the short-lived passes that start event battles. */
export class Events {
  private readonly store: Store
  private readonly now: () => number
  private readonly keys: Map<number, KeyObject>
  /** A restart voids outstanding passes; the client then asks again with the token. */
  private readonly secret = randomBytes(32)

  constructor(store: Store, publicKeys: string, now: () => number) {
    this.store = store
    this.now = now
    this.keys = parsePublicKeys(publicKeys)
  }

  private mac(body: Buffer) {
    return createHmac('sha256', this.secret).update(body).digest().subarray(0, 16)
  }

  private issuePass(eventId: string): string {
    const body = Buffer.alloc(12)
    body.write(eventId, 'hex')
    body.writeUInt32BE(Math.floor((this.now() + PASS_MS) / 1000), 8)
    return Buffer.concat([body, this.mac(body)]).toString('base64url')
  }

  private readPass(pass: string): string {
    const bytes = Buffer.from(pass, 'base64url')
    if (bytes.length !== 28) throw new GameError('event_invalid')
    const body = bytes.subarray(0, 12)
    if (!timingSafeEqual(bytes.subarray(12), this.mac(body))) throw new GameError('event_expired')
    if (body.readUInt32BE(8) * 1000 <= this.now()) throw new GameError('event_expired')
    return body.subarray(0, 8).toString('hex')
  }

  /** The event behind a pass, if it can be played now. */
  async open(pass: string): Promise<GameEvent> {
    const event = await this.store.getEvent(this.readPass(pass))
    if (!event) throw new GameError('event_invalid')
    assertOpen(event, this.now())
    return event
  }

  private async eventOfToken(token: string): Promise<GameEvent> {
    const { eventId, slot } = readEventToken(this.keys, token)
    const event = await this.store.getEvent(eventId)
    if (!event) throw new GameError('event_invalid')
    assertOpen(event, this.now())
    // A still QR of a rotating event is a copy of nothing the venue shows.
    if (event.rotating && slot === null) throw new GameError('event_invalid')
    if (slot !== null && Math.abs(slot - slotOf(this.now())) > 1) throw new GameError('event_expired')
    return event
  }

  async peek(request: { token: string } | { pass: string }, player: PlayerSave | null): Promise<EventPreview> {
    const event = 'token' in request ? await this.eventOfToken(request.token) : await this.open(request.pass)
    // Only a fresh scan counts, not the same visitor coming back with a pass.
    if ('token' in request) await this.store.addEventStats(event.eventId, { scans: 1 })
    // Stamped before the capture limit: a stop visited is a stop visited.
    const stamps = player ? await stampStop(this.store, player.id, event.eventId, this.now()) : []
    const progress = player?.events[event.eventId]
    const remaining = player ? Math.max(0, event.limit - (progress?.captures ?? 0)) : null
    return {
      pass: 'token' in request ? this.issuePass(event.eventId) : request.pass,
      name: event.name,
      endsAt: event.endsAt,
      limit: event.limit,
      remaining,
      sure: (progress?.misses ?? 0) >= EVENT_SURE_AFTER,
      spawns: event.spawns.map(({ element, family }) => ({ element, family })),
      stamps,
    }
  }
}
