import {
  isHighRarity,
  presetSlotsContaining,
  GEARS,
  releaseBlockOf,
  shardYield,
  speciesOf,
  totalShards,
  type MonsterSave,
  type PublicPlayer,
  type Shards,
} from '@qrm/shared'
import { app } from '../app.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { HEIGHT, WIDTH, type BaseScene } from './base.ts'
import { choose, say, toast } from './dialog.ts'
import { displayNameOf, formatShards, presetTitle } from './storage-widgets.ts'
import { button, label, panel } from './widgets.ts'

export interface BlockedSummary {
  locked: number
  party: number
  buddy: number
  preset: number
}

function blockReasonText(player: PublicPlayer, id: string): string | null {
  const block = releaseBlockOf(player, id)
  if (!block) return null
  if (block === 'in_preset') {
    const names = presetSlotsContaining(player.presets, id)
      .map((slot) => presetTitle(player.presets[slot]!, slot))
      .join(t('listComma'))
    return t('releaseBlockedInPreset', { presets: names })
  }
  return errorText(block)
}

function formatBlockedSummary(summary: BlockedSummary): string | null {
  const parts: string[] = []
  if (summary.locked > 0) parts.push(t('releaseBatchLockedCount', { n: summary.locked }))
  if (summary.party > 0) parts.push(t('releaseBatchPartyCount', { n: summary.party }))
  if (summary.buddy > 0) parts.push(t('releaseBatchBuddyCount', { n: summary.buddy }))
  if (summary.preset > 0) parts.push(t('releaseBatchPresetCount', { n: summary.preset }))
  if (parts.length === 0) return null
  return t('releaseBatchNote', { list: parts.join(t('listComma')) })
}

/** Modal confirmation box showing release details and shards earned. */
function showReleaseModal(
  scene: BaseScene,
  title: string,
  lines: string[],
  shards: Shards,
  extraNote?: string | null,
  gearNote?: string | null,
): Promise<boolean> {
  const close = scene.openModal()
  const depth = 120
  const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.65).setOrigin(0).setDepth(depth).setInteractive()
  const bodyLines = [
    ...lines,
    t('releaseGainLine', { shards: formatShards(shards) }),
    ...(gearNote ? [gearNote] : []),
    ...(extraNote ? [extraNote] : []),
  ]
  const heading = label(scene, WIDTH / 2, 0, title, { size: 16, align: 'center', wrap: WIDTH - 64 }).setDepth(depth + 1)
  const body = label(scene, WIDTH / 2, 0, bodyLines.join('\n'), { size: 14, align: 'center', wrap: WIDTH - 64 }).setDepth(depth + 1)
  const boxH = Math.min(HEIGHT - 40, heading.height + body.height + 156)
  const top = Math.round((HEIGHT - boxH) / 2)
  const frame = panel(scene, 16, top, WIDTH - 32, boxH).setDepth(depth)
  heading.setY(top + 16)
  body.setY(top + heading.height + 26)

  return new Promise((done) => {
    const finish = (ok: boolean) => {
      for (const object of [shade, frame, heading, body]) object.destroy()
      confirmBtn.destroy()
      cancelBtn.destroy()
      close()
      done(ok)
    }
    const confirmBtn = button(scene, {
      id: 'release-confirm',
      x: 32,
      y: top + boxH - 114,
      w: WIDTH - 64,
      h: 48,
      text: t('releaseConfirmBtn'),
      fill: 0xffd0d0,
      onPress: () => finish(true),
    })
    confirmBtn.container.setDepth(depth + 2)
    const cancelBtn = button(scene, {
      id: 'cancel',
      x: 32,
      y: top + boxH - 58,
      w: WIDTH - 64,
      h: 48,
      text: t('cancel'),
      sfx: 'cancel',
      onPress: () => finish(false),
    })
    cancelBtn.container.setDepth(depth + 2)
  })
}

function secondConfirmHighRarity(scene: BaseScene, question: string): Promise<boolean> {
  return choose(
    scene,
    question,
    [
      { id: 'release-confirm-2', text: t('releaseYesForever'), value: true, fill: 0xffb8b8 },
      { id: 'cancel', text: t('cancel'), value: false },
    ],
    130,
  )
}

/** Single-monster release flow with block explanation, shard preview, and epic/legendary double confirmation. Returns a toast message on success. */
export async function releaseSingle(scene: BaseScene, id: string): Promise<string | null> {
  const player = app.player
  if (!player) return null
  const monster = player.monsters[id]
  if (!monster) return null

  const blocked = blockReasonText(player, id)
  if (blocked) {
    await say(scene, blocked, 120)
    return null
  }

  const name = displayNameOf(monster)
  const species = speciesOf(monster.genome)
  const { element, count } = shardYield(monster)
  const preview: Shards = { fire: 0, water: 0, electric: 0, wood: 0, [element]: count }

  const first = await showReleaseModal(
    scene,
    t('releaseTitle'),
    [`${name}  Lv.${monster.level} (${t(`rarity_${species.rarity}`)})`],
    preview,
    null,
    monster.gear ? t('releaseGearOne', { gear: GEARS[monster.gear].name[getLanguage()] }) : null,
  )
  if (!first) return null

  if (isHighRarity(monster.genome)) {
    const second = await secondConfirmHighRarity(
      scene,
      t('releaseHighWarn', { name, rarity: t(`rarity_${species.rarity}`) }),
    )
    if (!second) return null
  }

  try {
    sound.play('cancel')
    const res = await app.releaseMonster(id)
    return t('releasedToast', { n: res.released, shards: formatShards(res.shards) })
  } catch (error) {
    toast(scene, errorText(error instanceof ApiError ? error.code : 'network'))
    return null
  }
}

/** Batch-release overview and confirmation flow with epic/legendary double confirmation. Returns a toast message on success. */
export async function releaseBatch(
  scene: BaseScene,
  ids: readonly string[],
  blockedSummary: BlockedSummary,
): Promise<string | null> {
  const player = app.player
  if (!player || ids.length === 0) return null
  const targets = ids.map((id) => player.monsters[id]).filter((m): m is MonsterSave => m !== undefined)
  if (targets.length === 0) return null

  const previewNames = targets.slice(0, 3).map((m) => `${displayNameOf(m)} Lv.${m.level}`)
  if (targets.length > 3) previewNames.push(t('releaseMore', { n: targets.length }))
  const shards = totalShards(targets)
  const note = formatBlockedSummary(blockedSummary)
  const worn = targets.filter((monster) => monster.gear).length

  const first = await showReleaseModal(
    scene,
    t('releaseOverview', { n: targets.length }),
    [previewNames.join(t('listComma'))],
    shards,
    note,
    worn > 0 ? t('releaseGearMany', { n: worn }) : null,
  )
  if (!first) return null

  const high = targets.filter((m) => isHighRarity(m.genome))
  if (high.length > 0) {
    const highNames = high.slice(0, 3).map((m) => displayNameOf(m)).join(t('listComma'))
    const second = await secondConfirmHighRarity(
      scene,
      t('releaseBatchHighWarn', { n: high.length, names: highNames }),
    )
    if (!second) return null
  }

  try {
    sound.play('cancel')
    const res = await app.releaseMonsters(targets.map((m) => m.id))
    return t('releasedToast', { n: res.released, shards: formatShards(res.shards) })
  } catch (error) {
    toast(scene, errorText(error instanceof ApiError ? error.code : 'network'))
    return null
  }
}
