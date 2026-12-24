import { MARK_REGIONS, REGIONS, type RegionId } from '@qrm/shared'
import { sound } from '../audio.ts'
import { getLanguage, t, type TextKey } from '../i18n.ts'
import { BOTTOM, HEIGHT, SAFE, WIDTH, type BaseScene } from './base.ts'
import { burst } from './fx.ts'
import { COLORS, button, label, panel } from './widgets.ts'

const BOX = { x: 8, y: BOTTOM - 150, w: WIDTH - 16, h: 142 }

/** Plays a short multi-line story sequence with a one-tap Skip button. */
export function playStory(scene: BaseScene, keys: readonly TextKey[], depth = 100): Promise<void> {
  if (keys.length === 0) return Promise.resolve()
  const close = scene.openModal()
  const frame = panel(scene, BOX.x, BOX.y, BOX.w, BOX.h).setDepth(depth)
  const body = label(scene, BOX.x + 16, BOX.y + 14, '', { size: 16, wrap: BOX.w - 32 }).setDepth(depth)
  const arrow = label(scene, BOX.x + BOX.w - 26, BOX.y + BOX.h - 26, '▼', { size: 12 }).setDepth(depth).setVisible(false)
  scene.tweens.add({ targets: arrow, y: arrow.y + 4, yoyo: true, repeat: -1, duration: 350 })

  let index = 0
  let full = ''
  let shown = 0
  let typing: Phaser.Time.TimerEvent | null = null
  let finished = false

  const reveal = () => {
    typing?.remove()
    typing = null
    shown = full.length
    body.setText(full)
    arrow.setVisible(true)
  }

  const startLine = () => {
    const raw = t(keys[index]!)
    body.setText(raw)
    full = body.getWrappedText(raw).join('\n')
    body.setText('')
    arrow.setVisible(false)
    shown = 0
    typing?.remove()
    typing = scene.time.addEvent({
      delay: 22,
      loop: true,
      callback: () => {
        shown += 1
        body.setText(full.slice(0, shown))
        if (shown % 3 === 0) sound.play('blip')
        if (shown >= full.length) reveal()
      },
    })
  }

  return new Promise((done) => {
    const cleanup = () => {
      if (finished) return
      finished = true
      typing?.remove()
      for (const object of [frame, body, arrow]) object.destroy()
      zone.destroy()
      skipBtn.destroy()
      close()
      done()
    }
    scene.onShutdown(cleanup)

    const zone = button(scene, {
      id: 'next',
      x: 0,
      y: BOX.y,
      w: WIDTH,
      h: HEIGHT - BOX.y,
      sfx: 'blip',
      invisible: true,
      onPress: () => {
        if (shown < full.length) return reveal()
        index += 1
        if (index >= keys.length) cleanup()
        else startLine()
      },
    })
    zone.container.setDepth(depth + 1)

    const skipBtn = button(scene, {
      id: 'skip',
      x: WIDTH - 92,
      y: BOX.y - 54,
      w: 84,
      h: 48,
      size: 14,
      text: t('storySkip'),
      sfx: 'cancel',
      onPress: cleanup,
    })
    skipBtn.container.setDepth(depth + 2)

    startLine()
  })
}

const MARK_COLORS: Record<RegionId, number> = {
  market: 0xf2734a,
  harbor: 0x3f8fe0,
  arcade: 0xf5c542,
  mountain: 0x4aa85a,
  tower: 0x8a52c8,
}

/** Shows the 4-slot Finder Mark case with a reveal flourish for the newly earned mark. */
export function showMarkCeremony(scene: BaseScene, newlyEarned: RegionId, earned: readonly RegionId[]): Promise<void> {
  const close = scene.openModal()
  const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.78).setOrigin(0).setDepth(110).setInteractive()
  const top = Math.max(SAFE.top + 60, Math.round((HEIGHT - 360) / 2))
  const frame = panel(scene, 16, top, WIDTH - 32, 344, COLORS.night).setDepth(111)
  const heading = label(scene, WIDTH / 2, top + 18, t('markGotTitle'), {
    size: 20,
    color: COLORS.gold,
    align: 'center',
    stroke: COLORS.ink,
  }).setDepth(112)
  const regionName = REGIONS[newlyEarned].name[getLanguage()]
  const sub = label(scene, WIDTH / 2, top + 54, t('markGotSub', { region: regionName, n: earned.length }), {
    size: 14,
    color: 0xffffff,
    align: 'center',
    wrap: WIDTH - 56,
  }).setDepth(112)

  const created: Array<{ destroy(): void }> = [shade, frame, heading, sub]
  const slotsY = top + 114
  MARK_REGIONS.forEach((region, index) => {
    const x = 28 + index * 78
    const has = earned.includes(region)
    const isNew = region === newlyEarned
    const box = scene.add.graphics().setDepth(112)
    if (has) {
      const color = MARK_COLORS[region]
      box.fillStyle(COLORS.ink).fillRect(x, slotsY, 68, 68)
      box.fillStyle(color).fillRect(x + 4, slotsY + 4, 60, 60)
      // QR finder-square emblem inside the mark.
      box.fillStyle(0xffffff).fillRect(x + 12, slotsY + 12, 44, 44)
      box.fillStyle(COLORS.ink).fillRect(x + 18, slotsY + 18, 32, 32)
      box.fillStyle(color).fillRect(x + 24, slotsY + 24, 20, 20)
    } else {
      box.fillStyle(0x16122a).fillRect(x, slotsY, 68, 68)
      box.lineStyle(3, 0x5c5478).strokeRect(x + 3, slotsY + 3, 62, 62)
      box.lineStyle(2, 0x3b3554).strokeRect(x + 14, slotsY + 14, 40, 40)
    }
    const caption = label(scene, x + 34, slotsY + 76, has ? REGIONS[region].name[getLanguage()] : t('markSlotEmpty'), {
      size: 14,
      color: has ? 0xfff4d0 : 0x7c7494,
      align: 'center',
      wrap: 74,
    }).setDepth(112)
    created.push(box, caption)

    if (isNew) {
      box.setAlpha(0)
      scene.tweens.add({ targets: box, alpha: 1, duration: 420 })
      scene.time.delayedCall(180, () => {
        if (!scene.scene.isActive()) return
        sound.play('level')
        burst(scene, x + 34, slotsY + 34, REGIONS[newlyEarned].element ?? 'heal', 114)
      })
    }
  })

  // All four marks together make a whole code: three finder squares and one alignment square.
  if (earned.length === MARK_REGIONS.length) {
    scene.time.delayedCall(1100, () => {
      if (scene.scene.isActive() && !finished) assembleCode(scene, top, created)
    })
  }

  let finished = false
  return new Promise((done) => {
    const cleanup = () => {
      if (finished) return
      finished = true
      for (const object of created) object.destroy()
      ok.destroy()
      close()
      done()
    }
    scene.onShutdown(cleanup)
    const ok = button(scene, {
      id: 'next',
      x: 90,
      y: top + 272,
      w: WIDTH - 180,
      h: 52,
      text: t('ok'),
      fill: COLORS.gold,
      onPress: cleanup,
    })
    ok.container.setDepth(113)
  })
}

/** Flies the four marks out of their slots into the corners of one complete code. */
function assembleCode(scene: BaseScene, top: number, created: Array<{ destroy(): void }>) {
  const size = 148
  const left = (WIDTH - size) / 2
  const y = top + 104
  const cover = scene.add.rectangle(24, top + 96, WIDTH - 48, 172, COLORS.night).setOrigin(0).setDepth(113).setAlpha(0)
  created.push(cover)
  scene.tweens.add({ targets: cover, alpha: 1, duration: 250 })
  const card = scene.add.rectangle(left - 6, y - 6, size + 12, size + 12, 0xffffff).setOrigin(0).setDepth(114).setAlpha(0)
  const modules = scene.add.graphics().setDepth(115).setAlpha(0)
  modules.fillStyle(COLORS.ink)
  for (let row = 0; row < 18; row++) {
    for (let col = 0; col < 18; col++) {
      const corner = (row < 7 && (col < 7 || col > 10)) || (row > 10 && col < 7)
      const align = row > 10 && col > 10
      if (!corner && !align && (row * 7 + col * 11 + row * col) % 3 === 0) modules.fillRect(left + 2 + col * 8, y + 2 + row * 8, 8, 8)
    }
  }
  created.push(card, modules)
  scene.tweens.add({ targets: card, alpha: 1, duration: 300 })
  scene.tweens.add({ targets: modules, alpha: 1, delay: 700, duration: 600, onComplete: () => sound.play('evolve') })

  const corners = [
    [left + 26, y + 26, 48],
    [left + size - 26, y + 26, 48],
    [left + 26, y + size - 26, 48],
    [left + size - 34, y + size - 34, 28],
  ] as const
  MARK_REGIONS.forEach((region, index) => {
    const [x, targetY, width] = corners[index]!
    const mark = scene.add.graphics().setDepth(116)
    const block = (half: number, color: number) => mark.fillStyle(color).fillRect(-half, -half, half * 2, half * 2)
    block(24, MARK_COLORS[region])
    block(18, 0xffffff)
    block(12, COLORS.ink)
    mark.setPosition(62 + index * 78, top + 148)
    created.push(mark)
    scene.tweens.add({ targets: mark, x, y: targetY, scale: width / 48, delay: 150 + index * 140, duration: 520, ease: 'Back.out' })
  })
}

/** The last card of the ending: the title the player now carries. */
export function showTitleCard(scene: BaseScene, title: string): Promise<void> {
  const close = scene.openModal()
  const top = Math.max(SAFE.top + 60, Math.round((HEIGHT - 300) / 2))
  const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.85).setOrigin(0).setDepth(110).setInteractive()
  const frame = panel(scene, 16, top, WIDTH - 32, 280, COLORS.night).setDepth(111)
  const heading = label(scene, WIDTH / 2, top + 30, t('titleCardHeading'), { size: 16, color: 0xffffff, align: 'center', wrap: WIDTH - 64 }).setDepth(112)
  const name = label(scene, WIDTH / 2, top + 92, title, { size: 24, color: COLORS.gold, align: 'center', stroke: COLORS.ink, wrap: WIDTH - 56 }).setDepth(112)
  const note = label(scene, WIDTH / 2, top + 150, t('titleCardNote'), { size: 14, color: 0xcfc6ff, align: 'center', wrap: WIDTH - 64 }).setDepth(112)
  sound.play('evolve')
  for (const x of [70, WIDTH / 2, WIDTH - 70]) burst(scene, x, top - 4, 'heal', 114)

  return new Promise((done) => {
    let finished = false
    const cleanup = () => {
      if (finished) return
      finished = true
      for (const object of [shade, frame, heading, name, note]) object.destroy()
      ok.destroy()
      close()
      done()
    }
    scene.onShutdown(cleanup)
    const ok = button(scene, { id: 'next', x: 90, y: top + 208, w: WIDTH - 180, h: 52, text: t('ok'), fill: COLORS.gold, onPress: cleanup })
    ok.container.setDepth(113)
  })
}
