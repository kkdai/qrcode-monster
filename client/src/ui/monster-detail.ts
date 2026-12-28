import type Phaser from 'phaser'
import {
  GEARS,
  MAX_LEVEL,
  TRAITS,
  TRAIT_LEVEL,
  activeTrait,
  expToNext,
  loadoutOf,
  monsterName,
  presetSlotsContaining,
  shardYield,
  speciesOf,
  statsOf,
  traitOf,
  type MonsterSave,
  type PublicPlayer,
} from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { EXTRA, HEIGHT, SAFE, WIDTH, type BaseScene } from './base.ts'
import { choose, toast } from './dialog.ts'
import { prompt } from './input.ts'
import { elementChip, moveName, rarityColor, statLine } from './monster-info.ts'
import { openMovePicker } from './move-picker.ts'
import { goTo } from './screen.ts'
import { openShareModal } from './share-modal.ts'
import { displayNameOf, formatShards } from './storage-widgets.ts'
import { COLORS, bar, button, label, panel, type Button } from './widgets.ts'

export interface MonsterDetailAction {
  id: string
  text: string
  fill?: number
  run: (dismiss: () => void) => Promise<void> | void
}

export interface MonsterDetailOptions {
  player: PublicPlayer
  monster: MonsterSave
  actions: MonsterDetailAction[]
  depth?: number
  /** Redraws the screen with this page open again, after the monster changed. */
  reopen: (toastMsg?: string) => void
  onClose?: () => void
}

/**
 * Shared monster detail modal used by both Party and Storage scenes.
 * Fits 360x640 and 390x844 across all three languages with traits, lock, and release.
 */
export function openMonsterDetail(scene: BaseScene, options: MonsterDetailOptions): () => void {
  const { player, monster, actions, reopen, depth = 50, onClose } = options
  const { id, genome, level } = monster
  const species = speciesOf(genome)
  const lang = getLanguage()
  const close = scene.openModal()
  const made: Array<{ destroy(): void }> = []
  const buttons: Button[] = []

  let closed = false
  const dismiss = () => {
    if (closed) return
    closed = true
    for (const object of made) object.destroy()
    for (const b of buttons) b.destroy()
    close()
    onClose?.()
  }

  // Rides the bottom edge on taller screens while using the full height on 360x640.
  const top = SAFE.top + EXTRA + 16
  const panelH = 616
  const add = <T extends Phaser.GameObjects.GameObject & { setDepth(d: number): unknown }>(object: T, offset = 1) => {
    object.setDepth(depth + offset)
    made.push(object)
    return object
  }

  add(scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.75).setOrigin(0).setInteractive(), 0)
  add(panel(scene, 8, top, WIDTH - 16, panelH), 0)

  const portrait = add(monsterImage(scene, 76, top + 134, genome, level, 2.6))
  scene.tweens.add({ targets: portrait, scaleY: 2.52, yoyo: true, repeat: -1, duration: 800 })

  add(label(scene, 148, top + 10, displayNameOf(monster), { size: 16, wrap: 194 }))
  if (monster.nickname) {
    add(label(scene, 148, top + 30, monsterName(genome, level, lang), { size: 14, color: 0x5a5078 }))
  }

  const [chipBg, chipText] = elementChip(scene, 148, top + 50, genome)
  add(chipBg)
  add(chipText)
  add(label(scene, 148 + chipText.width + 18, top + 51, t(`rarity_${species.rarity}`), { size: 14, color: rarityColor(genome) }))

  const max = statsOf(genome, level).hp
  add(label(scene, 148, top + 74, `Lv.${level}  HP ${monster.hp}/${max}`, { size: 14, ...(monster.hp === 0 ? { color: COLORS.red } : {}) }))
  add(bar(scene, 150, top + 96, 182, 8, monster.hp / max).g)
  add(bar(scene, 150, top + 110, 182, 5, level >= MAX_LEVEL ? 1 : monster.exp / expToNext(level), 0x58b8f4).g)
  const maxed = level >= MAX_LEVEL
  add(label(scene, 148, top + 118, maxed ? `★ ${t('maxTitle')}` : `EXP ${monster.exp}/${expToNext(level)}`, { size: 14, color: maxed ? 0x9a6a00 : 0x5a5078 }))
  if (maxed) add(scene.add.rectangle(76, top + 73, 120, 124).setStrokeStyle(4, COLORS.gold))

  // Shard yield and protection badges (locked / party / preset).
  const yieldInfo = shardYield(monster)
  const shardText = formatShards({ fire: 0, water: 0, electric: 0, wood: 0, [yieldInfo.element]: yieldInfo.count })
  const badges: string[] = []
  if (monster.locked) badges.push(t('lockedBadge'))
  if (player.party.includes(id)) badges.push(t('inPartyBadge'))
  if (presetSlotsContaining(player.presets, id).length > 0) badges.push(t('inPresetBadge'))
  const metaLine = badges.length > 0 ? `${t('shardGain', { shards: shardText })} [${badges.join('/')}]` : t('shardGain', { shards: shardText })
  const meta = add(label(scene, 24, top + 140, metaLine, { size: 14, color: 0x5a5078, wrap: 312 }))

  // Stats (2x2).
  const statsY = Math.round(meta.y + meta.height + 6)
  statLine(statsOf(genome, level)).forEach((line, i) => {
    add(label(scene, 24 + (i % 2) * 164, statsY + Math.floor(i / 2) * 20, line, { size: 14 }))
  })

  // Moves (header + 1-2 rows).
  const movesY = statsY + 44
  add(label(scene, 24, movesY, t('moves'), { size: 14, color: 0x5a5078 }))
  const moves = loadoutOf(genome, level, monster.moves)
  moves.forEach((move, i) => {
    add(label(scene, 24 + (i % 2) * 164, movesY + 18 + Math.floor(i / 2) * 20, `・${moveName(move)}`, { size: 14 }))
  })
  const movesBottom = movesY + 18 + Math.ceil(moves.length / 2) * 20

  // Trait card: full description once awakened at Lv.20, preview before Lv.20.
  const trait = TRAITS[traitOf(genome)]
  const awake = activeTrait(genome, level) !== null
  const sep = lang === 'en' ? ': ' : '：'
  const traitHeading = `${awake ? t('trait') : t('traitLocked', { n: TRAIT_LEVEL })}${sep}${trait.name[lang]}`
  const traitY = movesBottom + 6
  const titleObj = add(label(scene, 30, traitY + 5, traitHeading, { size: 14, color: awake ? 0x7a2f8c : 0x5a5078, wrap: 300 }), 2)
  let traitInnerH = titleObj.height
  if (awake) {
    const descObj = add(label(scene, 30, Math.round(titleObj.y + titleObj.height + 2), trait.description[lang], { size: 14, wrap: 300 }), 2)
    traitInnerH += 2 + descObj.height
  }
  const traitBox = scene.add.graphics().setDepth(depth + 1)
  traitBox.fillStyle(awake ? 0xf2e8ff : COLORS.panelShade).fillRoundedRect(22, traitY, WIDTH - 44, traitInnerH + 10, 4)
  traitBox.lineStyle(1, awake ? 0xc098e0 : 0xc8bca0).strokeRoundedRect(22, traitY, WIDTH - 44, traitInnerH + 10, 4)
  made.push(traitBox)

  // Action buttons anchored near the bottom so they stay thumb-reachable and never collide with traits.
  const actionStartY = top + 390
  const isBuddy = player.buddy === id
  const nameMemories: MonsterDetailAction = {
    id: 'name-memories',
    text: t('nameMemoriesBtn'),
    fill: 0xffeef4,
    run: async () => {
      const picked = await choose<'rename' | 'memories' | 'buddy' | null>(
        scene,
        displayNameOf(monster),
        [
          { id: 'rename', text: t('rename'), value: 'rename' },
          { id: 'memories', text: t('buddyMemories'), value: 'memories' },
          { id: 'toggle-buddy', text: isBuddy ? t('buddyRest') : t('buddyWalk'), value: 'buddy' },
          { id: 'cancel', text: t('cancel'), value: null },
        ],
        depth + 60,
      )
      if (picked === 'rename') {
        const nickname = await prompt(scene, t('rename'), {
          placeholder: t('nicknamePlaceholder'),
          maxLength: 12,
          value: monster.nickname ?? '',
          allowEmpty: true,
        })
        if (nickname !== null) {
          try {
            await app.post(`/api/monsters/${id}/nickname`, { nickname })
            dismiss()
            reopen()
          } catch (error) {
            toast(scene, errorText(error instanceof ApiError ? error.code : 'network'))
          }
        }
      } else if (picked === 'memories') {
        dismiss()
        goTo(scene, 'memories', { monsterId: id, from: scene.scene.key })
      } else if (picked === 'buddy') {
        try {
          await app.post('/api/buddy', { id: isBuddy ? null : id })
          dismiss()
          reopen(isBuddy ? t('buddyRestDone') : t('buddyWalkDone', { name: displayNameOf(monster) }))
        } catch (error) {
          toast(scene, errorText(error instanceof ApiError ? error.code : 'network'))
        }
      }
    },
  }
  const worn = monster.gear ? GEARS[monster.gear].name[lang] : null
  const tune: MonsterDetailAction = {
    id: 'tune',
    text: worn ? `${t('tuneBtn')}\n[${worn}]` : t('tuneBtn'),
    fill: 0xd8ecff,
    run: async () => {
      const picked = await choose<'gear' | 'moves' | null>(scene, displayNameOf(monster), [
        { id: 'tune-gear', text: worn ? t('tuneGear', { name: worn }) : t('tuneNoGear'), value: 'gear' },
        { id: 'tune-moves', text: t('tuneMoves'), value: 'moves' },
        { id: 'cancel', text: t('cancel'), value: null },
      ], depth + 60)
      if (picked === 'gear') goTo(scene, 'gear', { monsterId: id, from: scene.scene.key })
      if (picked === 'moves' && (await openMovePicker(scene, id, depth + 60))) {
        dismiss()
        reopen(t('moveSaved'))
      }
    },
  }
  ;[...actions, nameMemories, tune].forEach((action, i) => {
    const madeBtn = button(scene, {
      id: action.id,
      x: 24 + (i % 2) * 160,
      y: actionStartY + Math.floor(i / 2) * 54,
      w: 152,
      h: 48,
      size: 14,
      text: action.text,
      ...(action.fill === undefined ? {} : { fill: action.fill }),
      onPress: () => void action.run(dismiss),
    })
    madeBtn.container.setDepth(depth + 2)
    buttons.push(madeBtn)
  })

  const closer = button(scene, {
    id: 'back',
    x: 24,
    y: top + 556,
    w: 152,
    h: 50,
    text: t('back'),
    sfx: 'cancel',
    onPress: dismiss,
  })
  closer.container.setDepth(depth + 2)
  buttons.push(closer)

  const sharer = button(scene, {
    id: 'share',
    x: 184,
    y: top + 556,
    w: 152,
    h: 50,
    text: t('share'),
    fill: COLORS.gold,
    onPress: () => void openShareModal(scene, player, monster),
  })
  sharer.container.setDepth(depth + 2)
  buttons.push(sharer)

  return dismiss
}
