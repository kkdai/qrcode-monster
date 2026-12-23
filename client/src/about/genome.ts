import { GENOME_PREFIX, type Genome } from '@qrm/shared'

/**
 * Same hash as the scan screen (scenes/scan.ts), which cannot be imported here without pulling in Phaser.
 * server/test/about.test.ts pins the result.
 */
export async function genomeOf(text: string): Promise<Genome> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(GENOME_PREFIX + text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
