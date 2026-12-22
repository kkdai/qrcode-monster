import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { PlayerSave } from '@qrm/shared'
import { GameError } from './errors.ts'
import type { Store } from './store/types.ts'

const hash = (secret: string) => createHash('sha256').update(secret).digest('hex')

export function issueCredentials() {
  const id = randomBytes(16).toString('hex')
  const secret = randomBytes(32).toString('base64url')
  return { id, token: `${id}.${secret}`, tokenHash: hash(secret) }
}

export async function authenticate(store: Store, token: string): Promise<PlayerSave> {
  const [id, secret] = token.split('.')
  const player = id && secret ? await store.get(id) : null
  if (!player || !timingSafeEqual(Buffer.from(hash(secret!)), Buffer.from(player.tokenHash))) {
    throw new GameError('unauthorized')
  }
  return player
}
