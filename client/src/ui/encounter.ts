import type { BattleSource } from '@qrm/shared'
import { app } from '../app.ts'
import { sound } from '../audio.ts'
import { errorText, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import type { BaseScene } from './base.ts'
import { say } from './dialog.ts'
import { encounterTransition } from './fx.ts'
import { loading } from './screen.ts'

/**
 * Opens a battle from a town screen. Resolves to false when the server refused and the player can
 * simply try again here; anything else is handed back to the caller as the thrown error.
 */
export async function startEncounter(scene: BaseScene, source: BattleSource, onStart?: () => void): Promise<boolean> {
  const close = scene.openModal()
  const stop = loading(scene, t('summoning'))
  try {
    await app.startBattle(source)
  } catch (error) {
    stop()
    close()
    const code = error instanceof ApiError ? error.code : 'network'
    if (code !== 'party_fainted' && code !== 'storage_full' && code !== 'rate_limited' && code !== 'busy') throw error
    await say(scene, errorText(code))
    return false
  }
  onStart?.()
  stop()
  sound.play('confirm')
  await encounterTransition(scene)
  scene.scene.start('battle')
  return true
}
