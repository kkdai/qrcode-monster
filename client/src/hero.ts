import { t } from './i18n.ts'

/** The commemorative title. It follows from the win itself, so nothing extra is saved. */
export function heroTitle(player: { trainersBeaten: readonly string[] }): string | null {
  return player.trainersBeaten.includes('towerGuardian') ? t('heroTitle') : null
}
