import { randomInt, type Rng } from './rng.ts'

/** 64 lowercase hex characters: SHA-256("qrm1:" + QR text). */
export type Genome = string

export const GENOME_PREFIX = 'qrm1:'

export function isGenome(value: unknown): value is Genome {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
}

export function genomeByte(genome: Genome, index: number): number {
  return parseInt(genome.slice(index * 2, index * 2 + 2), 16)
}

export function randomGenome(rng: Rng): Genome {
  return Array.from({ length: 32 }, () => randomInt(rng, 0, 255).toString(16).padStart(2, '0')).join('')
}
