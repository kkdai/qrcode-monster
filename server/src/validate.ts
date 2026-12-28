import {
  GEARS,
  ITEM_PRICES,
  LOADOUT_SIZE,
  EVENT_ID_PATTERN,
  EVENT_TOKEN_PATTERN,
  MAX_BATCH_RELEASE,
  MAX_ORIGIN_LENGTH,
  MOVES,
  PRESET_COUNT,
  REGIONS,
  REPORT_REASONS,
  STARTERS,
  TRAINERS,
  isCardId,
  isEmoteId,
  isFriendHandle,
  isGenome,
  type Action,
  type BattleSource,
  type ClientMessage,
  type CreatePlayerRequest,
  type FriendStatus,
  type GearId,
  type ItemId,
  type MoveId,
  type RegionId,
  type ReportReason,
  type StarterId,
  type TrainerId,
} from '@qrm/shared'
import { GameError } from './errors.ts'

type Fields = Record<string, unknown>

function fields(value: unknown): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new GameError('bad_request')
  return value as Fields
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) throw new GameError('bad_request')
  return value
}

function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new GameError('bad_request')
  }
  return value
}

function keyOf<T extends object>(table: T, value: unknown): keyof T & string {
  if (typeof value !== 'string' || !Object.hasOwn(table, value)) throw new GameError('bad_request')
  return value as keyof T & string
}

/** 1 to 12 visible characters. */
function displayName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : ''
  if ([...name].length < 1 || [...name].length > 12 || /\p{C}/u.test(name)) throw new GameError('bad_request')
  return name
}

export function parseCreatePlayer(body: unknown): CreatePlayerRequest {
  const { name, starter } = fields(body)
  return { name: displayName(name), starter: keyOf(STARTERS, starter) as StarterId }
}

export function parsePurchase(body: unknown): { item: ItemId; qty: number } {
  const { item, qty } = fields(body)
  return { item: keyOf(ITEM_PRICES, item), qty: integer(qty, 1, 99) }
}

export function parseCraft(body: unknown): { gear: GearId; owned: number } {
  const { gear, owned } = fields(body)
  return { gear: keyOf(GEARS, gear), owned: integer(owned, 0, 1_000_000) }
}

/** Null takes the gear off. */
export function parseEquip(body: unknown): GearId | null {
  const { gear } = fields(body)
  return gear === null ? null : keyOf(GEARS, gear)
}

export function parseMoves(body: unknown): MoveId[] {
  const { moves } = fields(body)
  if (!Array.isArray(moves) || moves.length !== LOADOUT_SIZE) throw new GameError('bad_request')
  return moves.map((move) => keyOf(MOVES, move) as MoveId)
}

export function parseParty(body: unknown): string[] {
  const { ids } = fields(body)
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 3) throw new GameError('invalid_party')
  return ids.map((id) => text(id, 64))
}

/** An empty string clears the nickname. */
export function parseNickname(body: unknown): string | null {
  const { nickname } = fields(body)
  return nickname === '' ? null : displayName(nickname)
}

export function parseLock(body: unknown): boolean {
  const { locked } = fields(body)
  if (typeof locked !== 'boolean') throw new GameError('bad_request')
  return locked
}

export function parseBuddy(body: unknown): string | null {
  const { id } = fields(body)
  return id === null ? null : text(id, 64)
}

/** An empty string clears the origin. Otherwise 1..20 visible code points with no control characters. */
export function parseOrigin(body: unknown): string | null {
  const { origin } = fields(body)
  if (origin === '') return null
  if (typeof origin !== 'string') throw new GameError('bad_request')
  const trimmed = origin.trim()
  if ([...trimmed].length < 1 || [...trimmed].length > MAX_ORIGIN_LENGTH || /\p{C}/u.test(trimmed)) {
    throw new GameError('bad_request')
  }
  return trimmed
}

export function parseBondAction(body: unknown): 'pet' | 'snack' {
  const { kind } = fields(body)
  if (kind !== 'pet' && kind !== 'snack') throw new GameError('bad_request')
  return kind
}

export function parseBatchRelease(body: unknown): string[] {
  const { ids } = fields(body)
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_BATCH_RELEASE) throw new GameError('bad_request')
  const parsed = ids.map((id) => text(id, 64))
  if (new Set(parsed).size !== parsed.length) throw new GameError('bad_request')
  return parsed
}

export function parsePresetSlot(raw: string): number {
  if (!/^\d+$/.test(raw)) throw new GameError('bad_request')
  const slot = Number(raw)
  if (!Number.isInteger(slot) || slot < 0 || slot >= PRESET_COUNT) throw new GameError('bad_request')
  return slot
}

/** An empty string resets the preset name to the default label. */
export function parsePresetName(body: unknown): string {
  const { name } = fields(body)
  return name === '' ? '' : displayName(name)
}

export function parsePresetSave(body: unknown): { name?: string } {
  if (body === undefined) return {}
  const { name } = fields(body)
  if (name === undefined) return {}
  return { name: name === '' ? '' : displayName(name) }
}

export function parseCardPause(body: unknown): boolean {
  const { paused } = fields(body)
  if (typeof paused !== 'boolean') throw new GameError('bad_request')
  return paused
}

export function parseDefenseAck(body: unknown): { challenges: number; holds: number; coins: number } {
  const { challenges, holds, coins } = fields(body)
  return {
    challenges: integer(challenges, 0, 1_000_000),
    holds: integer(holds, 0, 1_000_000),
    coins: integer(coins, 0, 1_000_000),
  }
}

/** Fixed-reason report only: rejects unknown reasons or any free-text extra fields. */
export function parseCardReport(body: unknown): ReportReason {
  const record = fields(body)
  if (Object.keys(record).length !== 1 || typeof record.reason !== 'string') throw new GameError('bad_request')
  if (!(REPORT_REASONS as readonly string[]).includes(record.reason)) throw new GameError('bad_request')
  return record.reason as ReportReason
}

export function parseFriendSettings(body: unknown): boolean {
  const { acceptInvites } = fields(body)
  if (typeof acceptInvites !== 'boolean') throw new GameError('bad_request')
  return acceptInvites
}

export function parseFriendHandle(raw: string): string {
  if (!isFriendHandle(raw)) throw new GameError('friend_not_found')
  return raw
}

export function parseFriendsQuery(query: Record<string, unknown>): { tab: FriendStatus; page: number; pageSize: number } {
  const rawTab = query.tab
  let tab: FriendStatus = 'friend'
  if (rawTab !== undefined) {
    if (rawTab !== 'friend' && rawTab !== 'pending') throw new GameError('bad_request')
    tab = rawTab
  }
  const parseNonNeg = (raw: unknown, fallback: number, min: number, max: number) => {
    if (raw === undefined) return fallback
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) throw new GameError('bad_request')
    const num = Number(raw)
    if (!Number.isInteger(num) || num < min || num > max) throw new GameError('bad_request')
    return num
  }
  const page = parseNonNeg(query.page, 0, 0, 100)
  const pageSize = parseNonNeg(query.pageSize, 10, 1, 20)
  return { tab, page, pageSize }
}

/** Exactly one of the token from the QR or the pass handed out for it. */
export function parseEventPeek(body: unknown): { token: string } | { pass: string } {
  const { token, pass } = fields(body)
  if (typeof pass === 'string' && pass.length <= 64) return { pass }
  if (typeof token !== 'string' || !EVENT_TOKEN_PATTERN.test(token)) throw new GameError('event_invalid')
  return { token }
}

const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/
const CARD_PATTERN = /^([0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/

export function parseRestore(body: unknown): { id: string; code: string; secret: string } {
  const { card, secret } = fields(body)
  if (typeof secret !== 'string' || !SECRET_PATTERN.test(secret)) throw new GameError('bad_request')
  const match = typeof card === 'string' ? CARD_PATTERN.exec(card) : null
  if (!match) throw new GameError('backup_invalid')
  return { id: match[1]!, code: match[2]!, secret }
}

function parseAction(value: unknown): Action {
  const action = fields(value)
  switch (action.type) {
    case 'move':
      return { type: 'move', move: keyOf(MOVES, action.move) as MoveId }
    case 'switch':
      return { type: 'switch', index: integer(action.index, 0, 2) }
    case 'potion':
    case 'potionBig':
    case 'tonic':
    case 'pebble':
    case 'cookie':
    case 'capsule':
    case 'capsulePlus':
    case 'run':
    case 'forfeit':
      return { type: action.type }
    default:
      throw new GameError('bad_request')
  }
}

function parseSource(value: unknown): BattleSource {
  const source = fields(value)
  if (source.type === 'grass') {
    if (source.region === undefined) return { type: 'grass' }
    return { type: 'grass', region: keyOf(REGIONS, source.region) as RegionId }
  }
  if (source.type === 'trainer') return { type: 'trainer', id: keyOf(TRAINERS, source.id) as TrainerId }
  if (source.type === 'scan' && isGenome(source.genome)) return { type: 'scan', genome: source.genome }
  if (source.type === 'card') {
    if (typeof source.cardId !== 'string') throw new GameError('bad_request')
    if (!isCardId(source.cardId)) throw new GameError('card_unavailable')
    return { type: 'card', cardId: source.cardId }
  }
  if (source.type === 'friend') {
    if (typeof source.handle !== 'string') throw new GameError('bad_request')
    if (!isFriendHandle(source.handle)) throw new GameError('friend_not_found')
    return { type: 'friend', handle: source.handle }
  }
  if (source.type === 'raid') return { type: 'raid' }
  if (source.type === 'bonus') {
    const bonus = text(source.bonus, 16)
    if (bonus !== 'festival' && !EVENT_ID_PATTERN.test(bonus)) throw new GameError('bad_request')
    return { type: 'bonus', bonus }
  }
  if (source.type === 'event') return { type: 'event', pass: text(source.pass, 64) }
  throw new GameError('bad_request')
}

export function parseClientMessage(raw: string): ClientMessage {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new GameError('bad_request')
  }
  const message = fields(parsed)
  switch (message.type) {
    case 'auth':
      return { type: 'auth', token: text(message.token, 200) }
    case 'battle.start':
      return { type: 'battle.start', source: parseSource(message.source) }
    case 'pvp.create':
    case 'pvp.quick':
    case 'pvp.season':
    case 'pvp.cancel':
    case 'pvp.rematch':
      return { type: message.type }
    case 'pvp.join':
      return { type: 'pvp.join', code: text(message.code, 5).toUpperCase() }
    case 'battle.action':
      return {
        type: 'battle.action',
        battleId: text(message.battleId, 64),
        turn: integer(message.turn, 1, 1_000_000),
        action: parseAction(message.action),
      }
    case 'battle.emote':
      // Fixed numeric emote IDs only: reject any extra keys or free text.
      if (Object.keys(message).length !== 3 || !isEmoteId(message.emote)) throw new GameError('bad_request')
      return {
        type: 'battle.emote',
        battleId: text(message.battleId, 64),
        emote: message.emote,
      }
    case 'friend.invite':
      if (typeof message.handle !== 'string') throw new GameError('bad_request')
      if (!isFriendHandle(message.handle)) throw new GameError('friend_not_found')
      return { type: 'friend.invite', handle: message.handle }
    case 'friend.inviteAccept':
      return { type: 'friend.inviteAccept', inviteId: text(message.inviteId, 64) }
    case 'friend.inviteDecline':
      return { type: 'friend.inviteDecline', inviteId: text(message.inviteId, 64) }
    default:
      throw new GameError('bad_request')
  }
}
