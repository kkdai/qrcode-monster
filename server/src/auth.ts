import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { PlayerSave } from '@qrm/shared'
import { GameError } from './errors.ts'
import type { Store } from './store/types.ts'

export const hashSecret = (secret: string) => createHash('sha256').update(secret).digest('hex')

export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function issueCredentials() {
  const id = randomBytes(16).toString('hex')
  const secret = randomBytes(32).toString('base64url')
  return { id, token: `${id}.${secret}`, tokenHash: hashSecret(secret) }
}

export function issueBackup(id: string) {
  const secret = randomBytes(32).toString('base64url')
  return { card: `${id}.${secret}`, backupHash: hashSecret(secret) }
}

export async function authenticate(store: Store, token: string): Promise<PlayerSave> {
  const parts = token.split('.')
  const [id, secret] = parts.length === 2 ? parts : []
  const player = id && secret ? await store.get(id) : null
  if (!player || !sameHash(hashSecret(secret!), player.tokenHash)) {
    throw new GameError('unauthorized')
  }
  return player
}
