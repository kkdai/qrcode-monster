import {
  FIFTH_MOVE_LEVEL,
  FIRST_CATCH_MAX_LEVEL,
  MAX_LEVEL,
  MAX_ORIGIN_LENGTH,
  QUEST_ALL_CAPSULES,
  QUEST_ALL_COINS,
  QUEST_COINS,
  QUEST_DEFS,
  TRAITS,
  TRAIT_LEVEL,
  hasCaught,
  monsterName,
  seasonTierDef,
  stageOf,
  traitOf,
  type BattleResult,
  type BattleSource,
  type Growth,
  type MonsterSave,
  type PublicPlayer,
  type Rewards,
} from '@qrm/shared'
import { app } from '../app.ts'
import { monsterTexture } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { updateWorld } from '../progress.ts'
import { BOTTOM, EXTRA, HEIGHT, SAFE, WIDTH, type BaseScene } from '../ui/base.ts'
import { choose, say, toast } from '../ui/dialog.ts'
import { prompt } from '../ui/input.ts'
import { burst, qrTexture } from '../ui/fx.ts'
import { moveName } from '../ui/monster-info.ts'
import { goTo } from '../ui/screen.ts'
import { openMovePicker } from '../ui/move-picker.ts'
import { openShareModal } from '../ui/share-modal.ts'
import { COLORS, button, label, panel, wait } from '../ui/widgets.ts'
import { LAYOUTS } from './battle-actor.ts'

/** Stats before and after, side by side. */
function levelPanel(scene: BaseScene, name: string, growth: Growth): Promise<void> {
  const close = scene.openModal()
  const dy = SAFE.top + Math.round(EXTRA / 2)
  const made = [panel(scene, 40, dy + 140, WIDTH - 80, 256).setDepth(90)] as Array<{ destroy(): void }>
  const add = <T extends Phaser.GameObjects.Text>(object: T) => {
    made.push(object.setDepth(91))
    return object
  }
  add(label(scene, WIDTH / 2, dy + 156, t('levelUp', { name, n: growth.to }), { size: 16, align: 'center', wrap: WIDTH - 100 }))
  add(label(scene, WIDTH / 2, dy + 200, `Lv.${growth.from} → Lv.${growth.to}`, { size: 14, color: 0x5a5078, align: 'center' }))
  ;(['hp', 'atk', 'def', 'spd'] as const).forEach((key, i) => {
    const y = dy + 232 + i * 28
    add(label(scene, 62, y, t(`stat_${key}`), { size: 14 }))
    add(label(scene, 196, y, String(growth.before[key]), { size: 14, align: 'right' }))
    add(label(scene, 214, y, '→', { size: 14 }))
    add(label(scene, 262, y, String(growth.after[key]), { size: 14, align: 'right' }))
    add(label(scene, 300, y, `+${growth.after[key] - growth.before[key]}`, { size: 14, color: 0x2a8a3a, align: 'right' }))
  })
  return new Promise((done) => {
    const ok = button(scene, {
      id: 'next',
      x: 110,
      y: dy + 340,
      w: 140,
      h: 48,
      text: t('ok'),
      onPress: () => {
        for (const object of made) object.destroy()
        ok.destroy()
        close()
        done()
      },
    })
    ok.container.setDepth(92)
  })
}

/** Silhouettes of the old and new forms alternate faster and faster, then the new one is revealed. */
async function evolution(scene: BaseScene, genome: string, growth: Growth, name: string, next: string) {
  const y = HEIGHT / 2 - 20
  const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x100a28, 1).setOrigin(0).setDepth(80)
  const old = monsterTexture(scene, genome, stageOf(growth.from))
  const fresh = monsterTexture(scene, genome, stageOf(growth.to))
  const sprite = scene.add.image(WIDTH / 2, y, old).setScale(5).setDepth(82)
  const code = scene.add.image(WIDTH / 2, y, qrTexture(scene)).setScale(2).setAlpha(0).setDepth(81)
  await say(scene, t('evolving', { name }), 85)
  sound.play('evolve')
  scene.tweens.add({ targets: code, scale: 18, angle: 180, alpha: { from: 0.5, to: 0 }, duration: 900, repeat: 2 })
  for (let i = 0, delay = 300; i < 16; i++, delay = Math.max(70, delay - 22)) {
    sprite.setTexture(i % 2 ? fresh : old).setTintFill(0xffffff)
    await wait(scene, delay)
  }
  sprite.setTexture(fresh).clearTint()
  scene.cameras.main.flash(500)
  burst(scene, WIDTH / 2, y, 'none', 83)
  burst(scene, WIDTH / 2, y, 'heal', 83)
  sound.play('level')
  scene.tweens.add({ targets: sprite, scale: 6, yoyo: true, duration: 220 })
  await say(scene, t('evolved', { name, next }), 85)
  for (const object of [shade, sprite, code]) object.destroy()
}

/** The monster lights up and its trait is named. */
async function awakening(scene: BaseScene, genome: string, level: number, name: string) {
  const y = HEIGHT / 2 - 80
  const trait = TRAITS[traitOf(genome)]
  const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x100a28, 0.92).setOrigin(0).setDepth(80)
  const ring = scene.add.circle(WIDTH / 2, y, 40).setStrokeStyle(6, COLORS.gold).setDepth(81)
  const sprite = scene.add.image(WIDTH / 2, y, monsterTexture(scene, genome, stageOf(level))).setScale(5).setDepth(82)
  sound.play('evolve')
  scene.tweens.add({ targets: ring, scale: 4, alpha: 0, duration: 700, repeat: 2 })
  await wait(scene, 900)
  scene.cameras.main.flash(300)
  burst(scene, WIDTH / 2, y, 'none', 83)
  sound.play('level')
  await say(scene, t('awakened', { name, trait: trait.name[getLanguage()] }), 85)
  await say(scene, trait.description[getLanguage()], 85)
  for (const object of [shade, ring, sprite]) object.destroy()
}

async function mastery(scene: BaseScene, genome: string, name: string) {
  const y = HEIGHT / 2 - 80
  const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x100a28, 0.92).setOrigin(0).setDepth(80)
  const frame = scene.add.rectangle(WIDTH / 2, y, 248, 248).setStrokeStyle(8, COLORS.gold).setDepth(81)
  const sprite = scene.add.image(WIDTH / 2, y, monsterTexture(scene, genome, stageOf(MAX_LEVEL))).setScale(5).setDepth(82)
  const title = label(scene, WIDTH / 2, y + 144, t('maxTitle'), { size: 24, color: COLORS.gold, align: 'center' }).setDepth(82)
  sound.play('evolve')
  scene.tweens.add({ targets: frame, scale: 1.08, yoyo: true, repeat: -1, duration: 500 })
  burst(scene, WIDTH / 2, y, 'none', 83)
  scene.cameras.main.flash(400)
  await say(scene, t('maxedMsg', { name }), 85)
  for (const object of [shade, frame, sprite, title]) object.destroy()
}

async function offerShare(scene: BaseScene, player: PublicPlayer, monsters: MonsterSave[], kind: 'caught' | 'evolved') {
  if (!scene.scene.isActive() || monsters.length === 0) return
  const displayName = (monster: MonsterSave) => monster.nickname ?? monsterName(monster.genome, monster.level, getLanguage())
  if (kind === 'caught' && monsters.length === 1) {
    let currentPlayer = player
    let currentMonster = monsters[0]!
    let originWritten = Boolean(currentMonster.origin)
    while (scene.scene.isActive()) {
      const choices = [
        ...(!originWritten ? [{ id: 'write-origin', text: t('originWriteCaught'), value: 'origin' as const }] : []),
        { id: 'share', text: t('shareCard'), value: 'share' as const, fill: COLORS.gold },
        { id: 'skip', text: t('skipContinue'), value: 'skip' as const },
      ]
      const picked = await choose<'origin' | 'share' | 'skip'>(
        scene,
        t('shareCaughtAsk', { name: displayName(currentMonster) }),
        choices,
      )
      if (!scene.scene.isActive() || picked === 'skip') return
      if (picked === 'share') {
        await openShareModal(scene, currentPlayer, currentMonster)
        return
      }
      // Never prefill or hint scanned QR text.
      const note = await prompt(scene, t('originPromptTitle'), {
        placeholder: t('originPlaceholder'),
        maxLength: MAX_ORIGIN_LENGTH,
        value: '',
        allowEmpty: false,
      })
      if (!scene.scene.isActive()) return
      if (note !== null) {
        try {
          await app.post(`/api/monsters/${currentMonster.id}/origin`, { origin: note })
          currentPlayer = app.player ?? currentPlayer
          currentMonster = currentPlayer.monsters[currentMonster.id] ?? { ...currentMonster, origin: note }
          originWritten = true
          toast(scene, t('originSaved'))
        } catch (error) {
          toast(scene, errorText(error instanceof ApiError ? error.code : 'network'))
        }
      }
    }
    return
  }
  const picked =
    monsters.length === 1
      ? await choose<MonsterSave | null>(scene, t('shareEvolvedAsk', { name: displayName(monsters[0]!) }), [
          { id: 'share', text: t('shareCard'), value: monsters[0]!, fill: COLORS.gold },
          { id: 'skip', text: t('skipContinue'), value: null },
        ])
      : await choose<MonsterSave | null>(scene, t('shareEvolvedMultiAsk'), [
          ...monsters.map((monster, index) => ({
            id: index === 0 ? 'share' : `share-${index}`,
            text: t('shareMonsterBtn', { name: displayName(monster) }),
            value: monster as MonsterSave | null,
            fill: COLORS.gold,
          })),
          { id: 'skip', text: t('skipContinue'), value: null },
        ])
  if (picked && scene.scene.isActive()) await openShareModal(scene, player, picked)
}

export async function showResults(
  scene: BaseScene,
  result: BattleResult,
  rewards: Rewards,
  player: PublicPlayer,
  tell: (text: string) => Promise<void>,
  context: { wild?: boolean; source?: BattleSource['type'] | null } = {},
) {
  if (result === 'win') sound.play('level')
  if (result === 'win' || result === 'lose' || result === 'draw') await tell(t(result))
  if (!scene.scene.isActive()) return
  if (context.wild && !hasCaught(player)) {
    const highest = Math.max(0, ...player.party.map((id) => player.monsters[id]?.level ?? 0))
    const canRescan = context.source === 'scan' && highest < FIRST_CATCH_MAX_LEVEL
    if (result === 'win') {
      await tell(t(canRescan ? 'firstCatchWinRescan' : 'firstCatchWinNoRescan'))
      if (!scene.scene.isActive()) return
    } else if (result === 'lose' && canRescan) {
      await tell(t('firstCatchLoseRescan'))
      if (!scene.scene.isActive()) return
    }
  }
  if (rewards.caught) {
    const caught = player.monsters[rewards.caught]!
    const name = monsterName(caught.genome, caught.level, getLanguage())
    await tell(t('joined', { name, where: t(player.party.includes(caught.id) ? 'party' : 'storage') }))
    await offerShare(scene, player, [caught], 'caught')
    if (!scene.scene.isActive()) return
  }
  if (rewards.coins > 0) {
    sound.play('buy')
    if (rewards.firstClear) await tell(t('firstClear'))
    await tell(t('coinsGot', { n: rewards.coins }))
    if (!scene.scene.isActive()) return
  }
  const evolved: MonsterSave[] = []
  for (const growth of rewards.growth) {
    if (!scene.scene.isActive()) return
    const monster = player.monsters[growth.id]
    if (!monster) continue
    const named = (level: number) => monster.nickname ?? monsterName(monster.genome, level, getLanguage())
    const before = named(growth.from)
    await tell(t('expGot', { name: before, n: growth.exp }))
    if (!scene.scene.isActive() || growth.to === growth.from) continue
    sound.play('level')
    burst(scene, 100, LAYOUTS.you.sprite.y - 72, 'heal')
    await levelPanel(scene, before, growth)
    for (const move of growth.learned) await tell(t('learned', { name: before, move: moveName(move) }))
    if (growth.evolved) {
      await evolution(scene, monster.genome, growth, before, monsterName(monster.genome, growth.to, getLanguage()))
      evolved.push(monster)
    }
    if (growth.from < TRAIT_LEVEL && growth.to >= TRAIT_LEVEL) {
      await awakening(scene, monster.genome, growth.to, named(growth.to))
      // Watching it happen is the explanation; the town need not repeat it.
      updateWorld(player.id, (progress) => {
        if (!progress.storiesSeen.includes('traitsIntro')) progress.storiesSeen.push('traitsIntro')
      })
    }
    if (growth.from < FIFTH_MOVE_LEVEL && growth.to >= FIFTH_MOVE_LEVEL) {
      const now = await choose(scene, t('fifthAsk', { name: named(growth.to) }), [
        { id: 'fifth-now', text: t('fifthNow'), value: true, fill: COLORS.gold },
        { id: 'skip', text: t('fifthLater'), value: false },
      ])
      if (now && scene.scene.isActive()) await openMovePicker(scene, monster.id)
    }
    if (growth.from < MAX_LEVEL && growth.to >= MAX_LEVEL && scene.scene.isActive()) await mastery(scene, monster.genome, named(growth.to))
  }
  if (evolved.length > 0) {
    await offerShare(scene, player, evolved, 'evolved')
    if (!scene.scene.isActive()) return
  }
  if (rewards.whiteout !== null) await tell(t('whiteout', { n: rewards.whiteout }))
  if (!scene.scene.isActive()) return
  if (rewards.quests) {
    for (const kind of rewards.quests.completed) {
      const target = QUEST_DEFS.find((def) => def.kind === kind)!.target
      sound.play('buy')
      await tell(t('questDoneMsg', { name: t(`quest_${kind}`, { n: target }), n: QUEST_COINS }))
    }
    if (rewards.quests.allDone) {
      sound.play('level')
      await tell(t('questAllDoneMsg', { coins: QUEST_ALL_COINS, capsules: QUEST_ALL_CAPSULES }))
    }
  }
}

/** The verdict of a PvP match, with the way to another one. It stays up until the player leaves. */
export function showMatchResults(scene: BaseScene, result: BattleResult, rewards: Rewards, player: PublicPlayer) {
  sound.play(result === 'win' ? 'level' : 'faint')
  const seasonExtra = rewards.season ? 46 : 0
  const questExtra = rewards.quests ? 44 : 0
  const extra = seasonExtra + questExtra
  const height = 356 + extra
  const top = Math.round((SAFE.top + BOTTOM) / 2) - Math.round(height / 2)
  scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.6).setOrigin(0).setDepth(80)
  panel(scene, 24, top, WIDTH - 48, height).setDepth(81)
  const line = (y: number, text: string, size = 14, color = COLORS.ink) =>
    label(scene, WIDTH / 2, top + y, text, { size, color, align: 'center', wrap: WIDTH - 72 }).setDepth(82)
  const verdict = result === 'win' ? 'win' : result === 'draw' ? 'draw' : 'lose'
  line(20, t(verdict), 36, verdict === 'win' ? COLORS.accent : COLORS.ink)
  line(84, rewards.coins > 0 ? t('matchCoins', { n: rewards.coins }) : t('noCoins'), 14, 0x8a6400)
  line(112, t('record', { w: player.pvp.wins, l: player.pvp.losses }))
  let curY = 140
  if (rewards.season) {
    const s = rewards.season
    const tier = seasonTierDef(s.tier).name[getLanguage()]
    const signed = s.delta > 0 ? `+${s.delta}` : String(s.delta)
    const note = s.counted
      ? t('seasonRatingLine', { rating: s.rating, delta: signed, tier })
      : s.reason === 'both_disconnected'
        ? t('seasonBothDcNote')
        : t('seasonPairCapNote', { max: s.pairMax })
    line(curY, note, 13, s.counted ? 0x3b2a6e : 0x5a5078)
    curY += seasonExtra
  }
  if (rewards.quests) {
    const questLine = rewards.quests.allDone
      ? t('pvpQuestAll', { coins: rewards.quests.coins, capsules: rewards.quests.capsules })
      : t('pvpQuestDone', { count: rewards.quests.completed.length, coins: rewards.quests.coins })
    line(curY, questLine, 14, 0x2a8a3a)
  }
  const status = line(150 + extra, '', 14, COLORS.red)
  const rematch = button(scene, {
    id: 'rematch',
    x: 60,
    y: top + 206 + extra,
    w: WIDTH - 120,
    h: 56,
    text: t('rematch'),
    fill: COLORS.accent,
    color: 0xffffff,
    onPress: () => {
      if (app.send({ type: 'pvp.rematch' })) rematch.setEnabled(false)
      else status.setText(t('networkError'))
    },
  })
  const leave = button(scene, {
    id: 'leave',
    x: 60,
    y: top + 276 + extra,
    w: WIDTH - 120,
    h: 56,
    text: t('leaveMatch'),
    sfx: 'cancel',
    onPress: () => {
      app.send({ type: 'pvp.cancel' })
      app.lobby = { waiting: null, offered: false }
      goTo(scene, 'lobby')
    },
  })
  rematch.container.setDepth(83)
  leave.container.setDepth(83)
  const show = (problem?: Parameters<typeof app.onLobby>[0]) => {
    if (problem) {
      status.setText(problem === 'network' ? t('waitLost') : errorText(problem))
      // Only a refusal that cannot change closes the door; the rest may be tried again.
      rematch.setEnabled(problem !== 'foe_left')
    } else if (app.lobby.waiting) {
      status.setText(t('rematchWaiting'))
      rematch.setEnabled(false)
    } else if (app.lobby.offered) status.setText(t('rematchOffered'))
  }
  app.onLobby = show
  scene.onShutdown(() => (app.onLobby = () => {}))
  show()
}
