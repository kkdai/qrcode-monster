import { FIFTH_MOVE_LEVEL, LOADOUT_SIZE, knownMoves, loadoutOf, moveOf, type MoveId } from '@qrm/shared'
import { app } from '../app.ts'
import { errorText, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { HEIGHT, WIDTH, type BaseScene } from './base.ts'
import { toast } from './dialog.ts'
import { ELEMENT_COLORS, moveName } from './monster-info.ts'
import { COLORS, button, label, panel, type Button } from './widgets.ts'

/** Picks which moves a monster brings into battle. Resolves true when a new choice was saved. */
export function openMovePicker(scene: BaseScene, id: string, depth = 110): Promise<boolean> {
  const monster = app.player!.monsters[id]!
  const known = knownMoves(monster.genome, monster.level)
  const free = monster.level >= FIFTH_MOVE_LEVEL
  const chosen = new Set<MoveId>(loadoutOf(monster.genome, monster.level, monster.moves))
  const close = scene.openModal()

  const height = 164 + known.length * 54
  const top = Math.round((HEIGHT - height) / 2)
  const made: Array<{ destroy(): void }> = [
    scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.7).setOrigin(0).setDepth(depth).setInteractive(),
    panel(scene, 16, top, WIDTH - 32, height).setDepth(depth),
    label(scene, WIDTH / 2, top + 12, t('moveTitle'), { size: 16, align: 'center' }).setDepth(depth + 1),
    label(scene, WIDTH / 2, top + 36, free ? t('moveHint') : t('moveLocked', { n: FIFTH_MOVE_LEVEL }), {
      size: 14,
      color: 0x5a5078,
      align: 'center',
      wrap: WIDTH - 56,
    }).setDepth(depth + 1),
  ]
  const rows: Button[] = []
  const buttons: Button[] = []

  return new Promise((done) => {
    const finish = (saved: boolean) => {
      for (const object of [...made, ...rows, ...buttons]) object.destroy()
      close()
      done(saved)
    }
    const place = (into: Button[], options: Parameters<typeof button>[1]) => {
      const one = button(scene, options)
      one.container.setDepth(depth + 2)
      into.push(one)
      return one
    }

    const draw = () => {
      for (const row of rows.splice(0)) row.destroy()
      known.forEach((move, i) => {
        const info = moveOf(move)
        const picked = chosen.has(move)
        const row = place(rows, {
          id: `pick-${move}`,
          x: 32,
          y: top + 76 + i * 54,
          w: WIDTH - 64,
          h: 48,
          fill: picked ? 0xfff0b8 : COLORS.panelShade,
          onPress: () => {
            // Tackle costs no energy, so there is always something to do.
            if (!free || move === 'tackle') return
            if (picked) chosen.delete(move)
            else if (chosen.size < LOADOUT_SIZE) chosen.add(move)
            draw()
          },
        })
        row.container.add([
          scene.add.rectangle(8, 8, 6, 32, ELEMENT_COLORS[info.element ?? 'none']).setOrigin(0),
          label(scene, 22, 5, `${picked ? '✓ ' : ''}${moveName(move)}`, { size: 14 }),
          label(scene, 22, 25, `${t(`element_${info.element ?? 'none'}`)} ${info.power || '—'}・${t('moveEnergy', { n: info.cost })}`, { size: 12, color: 0x5a5078 }),
        ])
      })
      save.setEnabled(free && chosen.size === LOADOUT_SIZE)
    }

    const bottom = top + height - 60
    place(buttons, { id: 'cancel', x: 32, y: bottom, w: 108, h: 48, size: 14, text: t('back'), sfx: 'cancel', onPress: () => finish(false) })
    const save = place(buttons, {
      id: 'move-save',
      x: 148,
      y: bottom,
      w: 180,
      h: 48,
      size: 14,
      fill: COLORS.gold,
      text: t('moveSave'),
      onPress: async () => {
        save.setEnabled(false)
        try {
          // Listed in the order known, so the battle menu keeps a stable layout.
          await app.post(`/api/monsters/${id}/moves`, { moves: known.filter((move) => chosen.has(move)) })
          finish(true)
        } catch (error) {
          toast(scene, errorText(error instanceof ApiError ? error.code : 'network'))
          save.setEnabled(true)
        }
      },
    })
    draw()
  })
}
