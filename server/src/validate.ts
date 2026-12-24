import {
  GEARS,
  ITEM_PRICES,
  LOADOUT_SIZE,
  MAX_BATCH_RELEASE,
  MOVES,
  PRESET_COUNT,
  REGIONS,
  STARTERS,
  TRAINERS,
  isGenome,
  type Action,
  type BattleSource,
  type ClientMessage,
  type CreatePlayerRequest,
  type GearId,
  type ItemId,
  type MoveId,
  type RegionId,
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
    default:
      throw new GameError('bad_request')
  }
}
