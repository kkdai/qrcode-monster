import { randomInt, type Rng } from './rng.ts'

/**
 * 64 lowercase hex characters: SHA-256("qrm1:" + QR text). Event monsters, which only the server
 * hands out, carry `EVENT_SUFFIX` after them.
 */
export type Genome = string

/** Not hex, so no QR text can hash into an event monster. */
export const EVENT_SUFFIX = 'g3'

export const GENOME_PREFIX = 'qrm1:'

export function isGenome(value: unknown): value is Genome {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
}

/** Any genome a monster may have: saves, battles and display. Scans accept only `isGenome`. */
export function isMonsterGenome(value: unknown): value is Genome {
  return isGenome(value) || (typeof value === 'string' && value.endsWith(EVENT_SUFFIX) && isGenome(value.slice(0, -EVENT_SUFFIX.length)))
}

export function isEventGenome(genome: Genome): boolean {
  return genome.length > 64 && genome.endsWith(EVENT_SUFFIX)
}

export function genomeByte(genome: Genome, index: number): number {
  return parseInt(genome.slice(index * 2, index * 2 + 2), 16)
}

export function randomGenome(rng: Rng): Genome {
  return Array.from({ length: 32 }, () => randomInt(rng, 0, 255).toString(16).padStart(2, '0')).join('')
}
