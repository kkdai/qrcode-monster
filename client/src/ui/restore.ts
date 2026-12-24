import { app } from '../app.ts'
import { sound } from '../audio.ts'
import { errorText, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import type { BaseScene } from './base.ts'
import { choose, say } from './dialog.ts'
import { goTo, loading } from './screen.ts'
import { COLORS } from './widgets.ts'

/** Guides the player through confirming and completing a backup card restore. */
export async function runRestoreFlow(scene: BaseScene, card: string): Promise<boolean> {
  const question = app.player ? t('restoreWarnReplace', { name: app.player.name }) : t('restoreConfirm')
  const confirmed = await choose(scene, question, [
    { id: 'yes', text: t('restoreGo'), value: true, fill: COLORS.gold },
    { id: 'cancel', text: t('cancel'), value: false },
  ])
  if (!confirmed) return false

  const close = scene.openModal()
  const stop = loading(scene, t('restoring'))
  try {
    await app.restore(card)
    stop()
    close()
  } catch (error) {
    stop()
    close()
    await say(scene, errorText(error instanceof ApiError ? error.code : 'network'))
    return false
  }

  sound.play('heal')
  await finishRestoredUi(scene)
  return true
}

/** Shown after a restore succeeds: tells the player their progress is back and nudges a fresh card. */
export async function finishRestoredUi(scene: BaseScene): Promise<void> {
  if (!scene.scene.isActive() || app.inBattle) return
  const next = await choose(scene, t('restoreDone'), [
    { id: 'make-backup', text: t('makeNewBackup'), value: 'backup' as const, fill: COLORS.gold },
    { id: 'later', text: t('later'), value: 'town' as const },
  ])
  if (!scene.scene.isActive() || app.inBattle) return
  if (next === 'backup') goTo(scene, 'backup', { from: 'town' })
  else if (scene.scene.key !== 'town') goTo(scene, 'town')
}
