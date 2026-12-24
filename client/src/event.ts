import { EVENT_TOKEN_PATTERN } from '@qrm/shared'
import { officialOrigins } from './origins.ts'

export type ParsedEvent = { kind: 'valid'; token: string } | { kind: 'broken' }

export const eventUrl = (token: string, origin = location.origin) => `${origin.replace(/\/$/, '')}/#event=${token}`

/** Reads `#event=...` from a URL hash. Returns null when the hash is not an event link. */
export function parseEventHash(hash: string): ParsedEvent | null {
  if (!/^#event(?:=|$)/i.test(hash)) return null
  const token = hash.slice('#event='.length)
  return EVENT_TOKEN_PATTERN.test(token) ? { kind: 'valid', token } : { kind: 'broken' }
}

/**
 * An event QR belongs to this site's origin; the same text from any other domain is an ordinary QR.
 * A damaged one of ours is reported as broken and never becomes a monster.
 */
export function parseEventScan(raw: string, origins: string | string[] = officialOrigins()): ParsedEvent | { kind: 'none' } {
  let parsed: URL
  try {
    parsed = new URL(raw.trim())
  } catch {
    return { kind: 'none' }
  }
  if (![origins].flat().includes(parsed.origin)) return { kind: 'none' }
  const hash = parseEventHash(parsed.hash)
  if (!hash) return { kind: 'none' }
  return parsed.pathname === '/' || parsed.pathname === '/index.html' ? hash : { kind: 'broken' }
}
