import { isPublicNameAllowed, type MonsterSave, type PublicPlayer } from '@qrm/shared'
import { t } from '../i18n.ts'
import { renderShareCard } from '../share-card.ts'
import { BOTTOM, HEIGHT, SAFE, WIDTH, type BaseScene } from './base.ts'
import { toast } from './dialog.ts'
import { canvasToBlob, saveImage, showImageOverlay } from './save-image.ts'
import { COLORS, button, label, panel, type Button } from './widgets.ts'

const DEPTH = 110

/**
 * Displays the generated 1080x1350 share card PNG with a long-pressable <img> overlay
 * and a Share / Save button. Always removes its DOM overlay if the scene shuts down.
 * When the monster has a private origin note, offers an opt-in toggle that ALWAYS defaults OFF.
 */
export function openShareModal(scene: BaseScene, player: PublicPlayer, monster: MonsterSave): Promise<void> {
  return new Promise((done) => {
    let closed = false
    let preview: { img: HTMLImageElement; destroy(): void } | null = null
    let saveBtn: Button | null = null
    let includeOrigin = false
    let renderSeq = 0
    const parts: Array<{ destroy(): void }> = []
    let releaseModal: (() => void) | null = scene.openModal()

    const cleanup = () => {
      if (closed) return
      closed = true
      preview?.destroy()
      preview = null
      saveBtn?.destroy()
      saveBtn = null
      for (const part of parts.splice(0)) part.destroy()
      releaseModal?.()
      releaseModal = null
      done()
    }
    scene.onShutdown(cleanup)

    const top = SAFE.top + 34
    const bottom = BOTTOM - 8
    const boxH = bottom - top

    const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.78).setOrigin(0).setDepth(DEPTH).setInteractive()
    const frame = panel(scene, 6, top, WIDTH - 12, boxH, COLORS.night).setDepth(DEPTH + 1)
    const title = label(scene, WIDTH / 2, top + 10, t('shareTitle'), { size: 16, color: COLORS.gold, align: 'center' }).setDepth(DEPTH + 2)
    parts.push(shade, frame, title)

    const buttonsY = bottom - 62
    const backBtn = button(scene, {
      id: 'back',
      x: 16,
      y: buttonsY,
      w: 112,
      h: 52,
      size: 16,
      text: t('back'),
      sfx: 'cancel',
      onPress: cleanup,
    })
    backBtn.container.setDepth(DEPTH + 3)
    parts.push(backBtn)

    const hint = label(scene, WIDTH / 2, 0, t('shareSaveHint'), {
      size: 14,
      color: 0xcfc6ff,
      align: 'center',
      wrap: WIDTH - 32,
    }).setDepth(DEPTH + 2)
    const privacy = label(scene, WIDTH / 2, 0, t('sharePrivacyNote'), {
      size: 14,
      color: 0xffdf90,
      align: 'center',
      wrap: WIDTH - 32,
    }).setDepth(DEPTH + 2)
    parts.push(hint, privacy)

    const hintY = buttonsY - 8 - hint.height
    const privacyY = hintY - 6 - privacy.height
    hint.setY(hintY)
    privacy.setY(privacyY)

    const hasOrigin = Boolean(monster.origin)
    const toggleH = hasOrigin ? 46 : 0
    const toggleY = hasOrigin ? privacyY - 6 - toggleH : privacyY

    // Fill available width (16px side margins) while preserving the 4:5 card aspect ratio.
    const imgTop = top + 36
    const imgBottom = hasOrigin ? toggleY - 6 : privacyY - 8
    const availH = Math.max(150, imgBottom - imgTop)
    const maxW = WIDTH - 32
    const cardW = Math.min(maxW, Math.round((availH * 4) / 5))
    const cardH = Math.round((cardW * 5) / 4)
    const cardX = Math.round((WIDTH - cardW) / 2)
    const cardY = imgTop + Math.round((availH - cardH) / 2)

    const rebuildCard = () => {
      const seq = ++renderSeq
      // Clear stale preview and save button synchronously before encoding the new card so toggling OFF can never save the old image.
      preview?.destroy()
      preview = null
      saveBtn?.destroy()
      saveBtn = null
      const canvas = renderShareCard(player, monster, { includeOrigin })
      void canvasToBlob(canvas).then(
        (blob) => {
          if (closed || !scene.scene.isActive() || seq !== renderSeq) return
          preview = showImageOverlay(scene, blob, { x: cardX, y: cardY, w: cardW, h: cardH }, t('shareTitle'))
          saveBtn = button(scene, {
            id: 'share-save',
            x: 136,
            y: buttonsY,
            w: 208,
            h: 52,
            size: 16,
            fill: COLORS.gold,
            text: t('saveBackup'),
            onPress: async () => {
              const result = await saveImage(blob, 'qrm-monster.png', { title: 'QR Code Monster' })
              if (!closed && result !== 'cancelled') {
                hint.setText(t('shareSaved')).setColor('#8fffb0')
              }
            },
          })
          saveBtn.container.setDepth(DEPTH + 3)
        },
        () => {
          if (!closed && seq === renderSeq) cleanup()
        },
      )
    }

    if (hasOrigin) {
      const toggleBtn = button(scene, {
        id: 'share-origin-toggle',
        x: 16,
        y: toggleY,
        w: WIDTH - 32,
        h: toggleH,
        size: 14,
        text: t('shareOriginOff'),
        fill: COLORS.panel,
        onPress: () => {
          if (!includeOrigin) {
            if (!monster.origin || !isPublicNameAllowed(monster.origin)) {
              toast(scene, t('shareOriginBlocked'))
              return
            }
            includeOrigin = true
          } else {
            includeOrigin = false
          }
          toggleBtn.label?.setText(includeOrigin ? t('shareOriginOn') : t('shareOriginOff'))
          rebuildCard()
        },
      })
      toggleBtn.container.setDepth(DEPTH + 3)
      parts.push(toggleBtn)
    }

    rebuildCard()
  })
}
