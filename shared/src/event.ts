import type { Localized } from './family.ts'
import type { Stamp } from './route.ts'
import type { Element } from './species.ts'

/** A signed event token: 74 bytes, or 78 with a rotation slot, as unpadded base64url. */
export const EVENT_TOKEN_PATTERN = /^(?:[A-Za-z0-9_-]{99}|[A-Za-z0-9_-]{104})$/
export const EVENT_ID_PATTERN = /^[0-9a-f]{16}$/

export const EVENT_SLOT_MS = 30_000
/** After this many battles in one event without a capture, the next capsule cannot fail. */
export const EVENT_SURE_AFTER = 3
export const MAX_EVENT_RECORDS = 20
export const MAX_EVENT_LIMIT = 100
/** A finished event can still be extended this long; player records are kept until then. */
export const EVENT_EXTEND_MS = 30 * 86_400_000

export interface EventSpawn {
  element: Element
  family: number
  weight: number
}

export interface GameEvent {
  eventId: string
  name: Localized
  startsAt: number
  endsAt: number
  /** How many monsters one player may capture. */
  limit: number
  level: number
  spawns: EventSpawn[]
  disabled: boolean
  rotating: boolean
  createdAt: number
}

/** Totals only: an event never keeps a list of who took part. */
export interface EventStats {
  scans: number
  participants: number
  captures: number
}

export interface EventProgress {
  captures: number
  misses: number
  /** Copied from the event so the record can be dropped once it is over. */
  endsAt: number
}

export interface EventPreview {
  /** Stands in for the token when starting the battle, so a rotating QR survives character creation. */
  pass: string
  name: Localized
  endsAt: number
  limit: number
  /** Null when nobody is signed in. */
  remaining: number | null
  sure: boolean
  /** What can show up, for silhouettes. */
  spawns: Array<{ element: Element; family: number }>
  /** Route stamps this scan added. */
  stamps: Stamp[]
}

export function emptyEventStats(): EventStats {
  return { scans: 0, participants: 0, captures: 0 }
}

/** Drops long-finished events first; the cap keeps a save from growing without bound. */
export function pruneEvents(events: Record<string, EventProgress>, now: number) {
  for (const [id, progress] of Object.entries(events)) if (progress.endsAt + EVENT_EXTEND_MS <= now) delete events[id]
  const ids = Object.keys(events)
  if (ids.length <= MAX_EVENT_RECORDS) return
  ids.sort((a, b) => events[a]!.endsAt - events[b]!.endsAt)
  for (const id of ids.slice(0, ids.length - MAX_EVENT_RECORDS)) delete events[id]
}
