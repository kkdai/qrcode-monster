import Phaser from 'phaser'
import {
  DAILY_PET_CAP,
  ELEMENTS,
  MARK_REGIONS,
  QUEST_COUNT,
  RAID_TITLES,
  REGIONS,
  TOWER_FLOORS,
  TRAIT_LEVEL,
  bondPointsOf,
  bondToday,
  dayOf,
  formatCardName,
  hasCaught,
  heartLevelOf,
  marksOf,
  personalityOf,
  questStatuses,
  regionOpen,
  seasonIdOf,
  seasonTierDef,
  stageOf,
  towerFloorIndex,
  type BattleSource,
  type FestivalId,
  type HeartLevel,
  type MonsterSave,
  type PersonalityId,
  type RegionId,
  type TrainerId,
} from '@qrm/shared'
import { app } from '../app.ts'
import {
  BUDDY_DECOR_ORIGIN_Y,
  PERSONALITY_EMOTE,
  buddyCrownTexture,
  buddyDecorOffset,
  buddyEmoteTexture,
  buddyReactionLine,
  buddyRibbonTexture,
  buddyStarTexture,
  heartsBar,
  spriteHeadAnchor,
  type BuddyEmote,
} from '../art/buddy.ts'
import { festivalDecor } from '../art/decor.ts'
import { MAPS, SPAWN, arcadePower, isPassageOpen, isTileWalkable, operate, type Exit, type MapDef, type MapId, type Npc } from '../art/map.ts'
import { monsterTexture, shadowTexture } from '../art/monsters.ts'
import { personTexture, type Facing } from '../art/people.ts'
import { TILE, buildMapAssets, paintGround, type MapAssets } from '../art/tiles.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t, trainerName, type TextKey } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { loadWorld, updateWorld, type WorldProgress } from '../progress.ts'
import { SIZE } from '../sprites/raster.ts'
import { BOTTOM, BaseScene, HEIGHT, SAFE, WIDTH, type Pad, type Target } from '../ui/base.ts'
import { choose, confirm, say, toast } from '../ui/dialog.ts'
import { dpad } from '../ui/dpad.ts'
import { burst, encounterTransition } from '../ui/fx.ts'
import { finishRestoredUi } from '../ui/restore.ts'
import { fadeIn, goTo, muteButton } from '../ui/screen.ts'
import { heroTitle } from '../hero.ts'
import { displayNameOf } from '../ui/storage-widgets.ts'
import { playStory, showMarkCeremony, showTitleCard } from '../ui/story.ts'
import { COLORS, button, drawPanel, label, wait } from '../ui/widgets.ts'

const SCALE = 2
const CELL = TILE * SCALE
const STEP_MS = 170
const ENCOUNTER_CHANCE = 0.12
const POSITION_KEY = 'qrm.position'
const DELTA: Record<Facing, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
const HELD_KEYS: Record<string, Facing> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' }
const STALL_KEYS: readonly TextKey[] = ['stallGrill', 'stallSweets', 'stallGames', 'stallTea']
const CIRCUIT_KEYS: readonly TextKey[] = ['circuit_0', 'circuit_1', 'circuit_2']
const SWITCH_TILES = ['p', 'q', 'r'] as const

const lines = (prefix: string, count = 5) => Array.from({ length: count }, (_, i) => `${prefix}_${i + 1}` as TextKey)

/** What plays on first arrival, and once after the region's guardian is beaten. */
const REGION_STORIES: Partial<Record<MapId, { region: RegionId; enter: readonly TextKey[]; clear: readonly TextKey[] }>> = {
  market: { region: 'market', enter: lines('story_market_in'), clear: lines('story_market_out') },
  harbor: { region: 'harbor', enter: lines('story_harbor_in'), clear: lines('story_harbor_out') },
  arcade: { region: 'arcade', enter: lines('story_arcade_in'), clear: lines('story_arcade_out') },
  mountain: { region: 'mountain', enter: lines('story_mountain_in'), clear: lines('story_mountain_out', 6) },
}

const GUARDIAN_LINES: Partial<Record<TrainerId, { before: TextKey; after: TextKey }>> = {
  marketGuardian: { before: 'marketGuardianPre', after: 'marketGuardianPost' },
  harborGuardian: { before: 'harborGuardianPre', after: 'harborGuardianPost' },
  arcadeGuardian: { before: 'arcadeGuardianPre', after: 'arcadeGuardianPost' },
  mountainGuardian: { before: 'mountainGuardianPre', after: 'mountainGuardianPost' },
  tower1: { before: 'tower1Pre', after: 'tower1Post' },
  tower2: { before: 'tower2Pre', after: 'tower2Post' },
  tower3: { before: 'tower3Pre', after: 'tower3Post' },
  tower4: { before: 'tower4Pre', after: 'tower4Post' },
  towerGuardian: { before: 'towerGuardianPre', after: 'towerGuardianPost' },
}

/** What people in town say once the Lord of Noise is gone. */
const AFTER_ENDING: Partial<Record<TextKey, TextKey>> = {
  npcScan: 'npcScanAfter',
  npcGrass: 'npcGrassAfter',
  npcTypes: 'npcTypesAfter',
}
const AFTER_ENDING_PROMPTS: Partial<Record<TrainerId, TextKey>> = {
  rookie: 'rookieAfter',
  ranger: 'rangerAfter',
  champion: 'championAfter',
}

interface Position {
  map: MapId
  x: number
  y: number
  facing: Facing
}

function canEnterMap(map: MapDef): boolean {
  if (map.region === null) return true
  return Boolean(app.player && regionOpen(app.player, map.region))
}

function loadPosition(world: WorldProgress): Position {
  try {
    const saved = JSON.parse(localStorage.getItem(POSITION_KEY) ?? '') as Partial<Position>
    const mapId: MapId = saved.map && Object.hasOwn(MAPS, saved.map) ? saved.map : 'town'
    const map = MAPS[mapId]
    if (
      map &&
      canEnterMap(map) &&
      typeof saved.x === 'number' &&
      typeof saved.y === 'number' &&
      saved.facing &&
      DELTA[saved.facing] &&
      isTileWalkable(map, saved.x, saved.y, world)
    ) {
      return { map: mapId, x: saved.x, y: saved.y, facing: saved.facing }
    }
  } catch {
    // No usable saved position: fall back to town spawn.
  }
  return { map: 'town', x: SPAWN.x, y: SPAWN.y, facing: 'down' }
}

/** Renders any overworld map. Scene key stays `town`. */
export class TownScene extends BaseScene {
  private map!: MapDef
  private assets!: MapAssets
  private worldProgress!: WorldProgress
  private position!: Position
  private floor!: Phaser.GameObjects.Image
  private hero!: Phaser.GameObjects.Sprite
  private buddyGroup: Phaser.GameObjects.Container | null = null
  private buddySprite: Phaser.GameObjects.Image | null = null
  private buddyDecor: Phaser.GameObjects.Image | null = null
  private buddyPos: { x: number; y: number; facing: Facing } | null = null
  private buddyTarget: Target | null = null
  private buddyTargetInView = false
  private heroMoveTween: Phaser.Tweens.Tween | null = null
  private buddyMoveTween: Phaser.Tweens.Tween | null = null
  private buddyIdleTween: Phaser.Tweens.Tween | null = null
  private buddyAnimTween: Phaser.Tweens.Tween | null = null
  private buddyIdleTimer: Phaser.Time.TimerEvent | null = null
  private buddyGreetTimer: Phaser.Time.TimerEvent | null = null
  private buddyTwirling = false
  private world!: Phaser.GameObjects.Container
  private actors!: Phaser.GameObjects.Container
  private people = new Map<Npc, Phaser.GameObjects.Sprite>()
  private neonSprites = new Map<number, Phaser.GameObjects.Image>()
  private leverSprites = new Map<'a' | 'b', Phaser.GameObjects.Image>()
  private switchSprites = new Map<number, Phaser.GameObjects.Image>()
  private knotSprites: Phaser.GameObjects.Image[] = []
  private plates: Phaser.GameObjects.GameObject[][] = []
  private neonProgress = 0
  private held: Facing[] = []
  private moving = false
  private busy = false
  private stride = 0

  constructor() {
    super('town')
  }

  create(data?: { banner?: boolean }) {
    fadeIn(this)
    this.held = []
    this.moving = false
    this.busy = false
    this.buddyGroup = null
    this.buddySprite = null
    this.buddyDecor = null
    this.buddyPos = null
    this.buddyTarget = null
    this.buddyTargetInView = false
    this.heroMoveTween = null
    this.buddyMoveTween = null
    this.buddyIdleTween = null
    this.buddyAnimTween = null
    this.buddyIdleTimer = null
    this.buddyGreetTimer = null
    this.buddyTwirling = false
    this.people.clear()
    this.neonSprites.clear()
    this.leverSprites.clear()
    this.switchSprites.clear()
    this.knotSprites = []
    this.plates = []

    this.worldProgress = loadWorld(app.player?.id)
    this.position = loadPosition(this.worldProgress)
    this.map = MAPS[this.position.map] ?? MAPS.town
    this.neonProgress = this.worldProgress.marketPuzzle ? 4 : 0

    if (!this.worldProgress.visited.includes(this.map.id)) {
      this.worldProgress = updateWorld(app.player?.id, (progress) => {
        if (!progress.visited.includes(this.map.id)) progress.visited.push(this.map.id)
      })
    }
    localStorage.setItem(POSITION_KEY, JSON.stringify(this.position))

    sound.music(this.map.music)
    this.assets = buildMapAssets(this, this.map)
    this.buildWorld()
    this.buildHud()
    this.follow()
    // The tower's floor strip sits where the banner would, and the badge above it already names the place.
    if (data?.banner && this.map.id !== 'tower') this.showBanner(t(this.map.nameKey))

    const onDown = (event: KeyboardEvent) => {
      if (!event.repeat) this.hold(HELD_KEYS[event.key], true)
    }
    const onUp = (event: KeyboardEvent) => this.hold(HELD_KEYS[event.key], false)
    const release = () => (this.held = [])
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', release)
    app.onInvite = () => void this.checkIncomingInvite()
    app.onLobby = (problem) => {
      if (problem && this.scene.isActive()) toast(this, problem === 'network' ? t('networkError') : errorText(problem))
    }
    this.onShutdown(() => {
      this.stopMotionTweens()
      app.onInvite = () => {}
      app.onLobby = () => {}
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', release)
      this.assets.release()
    })

    void this.runStartupEvents()
  }

  private async checkIncomingInvite() {
    if (!this.scene.isActive() || this.busy) return
    const invite = app.takeIncomingInvite()
    if (!invite || performance.now() >= invite.expiresAt) return
    const sender = formatCardName(invite.fromName, invite.fallbackCode, getLanguage())
    await this.during(async () => {
      const accepted = await choose<boolean>(this, t('friendInviteReceived', { name: sender }), [
        { id: 'invite-accept', text: t('friendInviteAccept'), value: true },
        { id: 'invite-skip', text: t('friendInviteSkip'), value: false },
      ])
      if (accepted) {
        if (performance.now() >= invite.expiresAt) {
          toast(this, errorText('invite_expired'))
          return
        }
        if (!app.acceptFriendInvite(invite.inviteId)) toast(this, t('networkError'))
      } else {
        app.declineFriendInvite(invite.inviteId)
      }
    })
  }

  private async runStartupEvents() {
    if (app.justRestored) {
      app.justRestored = false
      await this.during(() => finishRestoredUi(this))
      if (!this.scene.isActive()) return
    } else if (app.notice) {
      const notice = app.notice
      app.notice = null
      await this.during(() => say(this, t(notice)))
      if (!this.scene.isActive()) return
    }

    const player = app.player
    if (!player) return

    const def = player.card.defense
    if (def.unseenChallenges > 0) {
      const seen = { challenges: def.unseenChallenges, holds: def.unseenHolds, coins: def.unseenCoins }
      await this.during(async () => {
        await say(this, t('cardDefenseNotice', { c: seen.challenges, h: seen.holds, coins: seen.coins }))
        await app.ackCardDefense(seen).catch(() => {})
      })
      if (!this.scene.isActive()) return
    }

    // Claim finished/defeated weekly raid reward once on next login (only for participants; never guilts non-participants).
    const raid = player.raid
    const mayHaveRaidReward =
      raid.unclaimed !== null || (raid.weekId !== '' && raid.damage > 0 && raid.claimedWeekId !== raid.weekId)
    if (mayHaveRaidReward) {
      const claimed = await app.claimRaid().catch(() => null)
      if (!this.scene.isActive()) return
      if (claimed?.claimed && claimed.reward) {
        const r = claimed.reward
        await this.during(() =>
          say(
            this,
            t(r.defeated ? 'raidClaimedDefeat' : 'raidClaimedParticipate', {
              title: RAID_TITLES[r.title][getLanguage()],
              coins: r.coins,
              shards: r.shards,
              el: t(`element_${r.element}`),
            }),
          ),
        )
        if (!this.scene.isActive()) return
      }
    }

    // Claim finished battle season cosmetic reward once on next login (only for participants; never shown to non-participants).
    const s = player.season
    const currentSeasonId = seasonIdOf(Date.now())
    const playedLast = s.wins + s.losses + s.draws > 0
    const mayHaveSeasonReward =
      s.pendingReward !== null ||
      (s.seasonId !== '' && s.seasonId !== currentSeasonId && playedLast && s.claimedSeasonId !== s.seasonId)
    if (mayHaveSeasonReward) {
      const claimed = await app.claimSeason().catch(() => null)
      if (!this.scene.isActive()) return
      if (claimed?.claimed && claimed.reward) {
        const r = claimed.reward
        const def = seasonTierDef(r.tier)
        const lang = getLanguage()
        await this.during(() =>
          say(
            this,
            t('seasonClaimNotice', {
              tier: def.name[lang],
              rating: r.rating,
              title: def.title[lang],
            }),
          ),
        )
        if (!this.scene.isActive()) return
      }
    }

    const seen = (id: string) => this.worldProgress.storiesSeen.includes(id)
    const markSeen = (id: string) => {
      this.worldProgress = updateWorld(player.id, (progress) => {
        if (!progress.storiesSeen.includes(id)) progress.storiesSeen.push(id)
      })
    }

    // Saves from before traits may already hold grown monsters, which get one explanation.
    const grown = Object.values(player.monsters).some((monster) => monster.level >= TRAIT_LEVEL)
    const buddy = this.currentBuddy()
    const buddyHeart = buddy ? heartLevelOf(bondPointsOf(buddy)) : 1
    let newsShown = false
    if (!seen('traitsIntro') && grown) {
      markSeen('traitsIntro')
      newsShown = true
      await this.during(() => say(this, t('traitsIntro', { n: TRAIT_LEVEL })))
      if (!this.scene.isActive()) return
    } else if (!seen('gearIntro') && (grown || ELEMENTS.some((element) => player.shards[element] > 0))) {
      // One piece of news per visit, so old saves are not buried in dialogs.
      markSeen('gearIntro')
      newsShown = true
      await this.during(() => say(this, t('gearIntro')))
      if (!this.scene.isActive()) return
    } else if (!seen('firstScanIntro') && !hasCaught(player)) {
      markSeen('firstScanIntro')
      newsShown = true
      await this.during(() => say(this, t('firstScanIntro')))
      if (!this.scene.isActive()) return
    } else if (!seen('buddyIntro') && buddy && hasCaught(player)) {
      markSeen('buddyIntro')
      newsShown = true
      await this.during(() => say(this, t('buddyIntro')))
      if (!this.scene.isActive()) return
    }

    if (this.map.id === 'town' && regionOpen(player, 'market') && !seen('townIntro')) {
      markSeen('townIntro')
      await this.during(() => playStory(this, lines('story_town')))
      return
    }

    if ((this.map.id === 'town' || this.map.id === 'tower') && heroTitle(player) && !seen('ending')) {
      markSeen('ending')
      await this.during(async () => {
        await playStory(this, lines('story_ending', 7))
        if (this.scene.isActive()) await showTitleCard(this, heroTitle(player)!)
      })
      return
    }
    if (this.map.id === 'tower' && !seen('towerEnter')) {
      markSeen('towerEnter')
      await this.during(() => playStory(this, lines('story_tower_in', 6)))
      return
    }

    const story = REGION_STORIES[this.map.id]
    let storyPlayed = false
    if (story) {
      const enterId = `${this.map.id}Enter`
      if (!seen(enterId)) {
        markSeen(enterId)
        storyPlayed = true
        await this.during(() => playStory(this, story.enter))
        if (!this.scene.isActive()) return
      }
      const earned = marksOf(player)
      if (earned.includes(story.region) && !this.worldProgress.marksShown.includes(story.region)) {
        storyPlayed = true
        await this.celebrateMark(story.region, story.clear, earned)
        if (!this.scene.isActive()) return
      }
    }

    // Heart level-up earned via PvE wins plays once on returning to town (one news item per visit, never overlapping stories).
    if (!newsShown && !storyPlayed && buddy && buddyHeart > this.seenHeartOf(buddy.id)) {
      await this.during(() => this.celebrateHeartUp(buddy, buddyHeart))
      if (!this.scene.isActive()) return
    }

    await this.checkIncomingInvite()
  }

  private async celebrateMark(region: RegionId, story: readonly TextKey[], earned: RegionId[]) {
    this.worldProgress = updateWorld(app.player?.id, (progress) => {
      if (!progress.marksShown.includes(region)) progress.marksShown.push(region)
    })
    await this.during(async () => {
      await playStory(this, story)
      if (!this.scene.isActive()) return
      await showMarkCeremony(this, region, earned)
    })
  }

  update() {
    const direction = this.held.at(-1)
    if (direction && this.free()) this.step(direction)
  }

  private free() {
    return !this.moving && !this.busy && this.activeTargets().some((target) => target.id === 'a')
  }

  private hold(direction: Facing | undefined, down: boolean) {
    if (!direction) return
    this.held = this.held.filter((other) => other !== direction)
    if (!down) return
    this.held.push(direction)
    if (this.free()) this.step(direction)
  }

  onKey(key: Pad | 'ok' | 'back') {
    if (!this.activeTargets().some((target) => target.id === 'a')) return super.onKey(key)
    if (key === 'ok') void this.interact()
    else if (key === 'back') goTo(this, 'party')
  }

  private isExitOpen(exit: Exit): boolean {
    if (!exit.requires) return true
    return Boolean(app.player && regionOpen(app.player, exit.requires))
  }

  private lockedText(exit: Exit) {
    const earned = app.player ? marksOf(app.player) : []
    const missing = MARK_REGIONS.filter((region) => !earned.includes(region)).map((region) => REGIONS[region].name[getLanguage()])
    return t(exit.lockedKey!, { list: missing.join(t('listComma')) })
  }

  private async openDoor(door: Exit) {
    if (!this.isExitOpen(door)) return say(this, this.lockedText(door))
    if (await confirm(this, t('towerEnterAsk', { n: (app.player?.towerFloor ?? 0) + 1 }))) this.travelTo(door.to, door.toX, door.toY, door.toFacing)
  }

  private barrierAt(x: number, y: number): Exit | undefined {
    return this.map.exits.find((exit) => !exit.door && !this.isExitOpen(exit) && (exit.barrierX ?? exit.x) === x && (exit.barrierY ?? exit.y) === y)
  }

  private exitAt(x: number, y: number): Exit | undefined {
    return this.map.exits.find((exit) => exit.x === x && exit.y === y)
  }

  private npcAt(x: number, y: number): Npc | undefined {
    return this.map.npcs.find((npc) => npc.x === x && npc.y === y)
  }

  private walkable(x: number, y: number): boolean {
    if (this.barrierAt(x, y)) return false
    return isTileWalkable(this.map, x, y, this.worldProgress)
  }

  /** Uses the last answer at once, then redresses if the server says the festival changed. */
  private dressForFestival() {
    const actors = this.actors
    let worn: FestivalId | null = null
    let decor: Phaser.GameObjects.Image[] = []
    const wear = (festival: FestivalId | null) => {
      if (festival === worn) return
      for (const piece of decor) piece.destroy()
      worn = festival
      decor = festival ? festivalDecor(this, festival, this.map.buildings, SCALE) : []
      actors.add(decor)
      this.sortActors()
    }
    wear(app.festivalId)
    void app.getFestival().then(
      // A rebuilt map has its own dressing under way.
      (festival) => void (this.scene.isActive() && this.actors === actors && wear(festival?.id ?? null)),
      () => {},
    )
  }

  private paintFloors() {
    paintGround(this, this.assets, this.map, 'ground', 0, this.worldProgress)
    paintGround(this, this.assets, this.map, 'ground2', 1, this.worldProgress)
  }

  private buildWorld() {
    this.paintFloors()
    this.floor = this.add.image(0, 0, this.assets.key('ground')).setOrigin(0).setScale(SCALE)
    if (this.map.theme !== 'market') {
      const k1 = this.assets.key('ground')
      const k2 = this.assets.key('ground2')
      this.time.addEvent({
        delay: 700,
        loop: true,
        callback: () => this.floor.setTexture(this.floor.texture.key === k1 ? k2 : k1),
      })
    }

    this.actors = this.add.container(0, 0)
    this.world = this.add.container(0, 0, [this.floor, this.actors])
    if (this.map.id === 'town') this.dressForFestival()

    this.map.grid.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const tile = row[x]!
        if (this.map.theme === 'town' && tile === 'T') {
          this.actors.add(this.add.image(x * CELL + CELL, (y + 2) * CELL, this.assets.key('tree')).setOrigin(0.5, 0.93).setScale(SCALE))
        } else if (this.map.theme === 'town' && tile === '"') {
          const tuft = this.add.image((x + 0.5) * CELL, (y + 1) * CELL + 1, this.assets.key('tuft')).setOrigin(0.5, 1).setScale(SCALE, SCALE * 0.75)
          this.actors.add(tuft)
          this.tweens.add({ targets: tuft, angle: { from: -4, to: 4 }, yoyo: true, repeat: -1, duration: 900, delay: ((x + y) % 7) * 130, ease: 'Sine.inOut' })
        } else if (this.map.theme === 'market' && tile === '"') {
          const steam = this.add.image((x + 0.5) * CELL, (y + 0.6) * CELL, this.assets.key('steam')).setScale(SCALE)
          this.actors.add(steam)
          this.tweens.add({
            targets: steam,
            y: steam.y - 6,
            alpha: { from: 0.9, to: 0.35 },
            yoyo: true,
            repeat: -1,
            duration: 950,
            delay: ((x * 3 + y) % 6) * 140,
            ease: 'Sine.inOut',
          })
        } else if (this.map.theme === 'market' && (tile === '0' || tile === '1' || tile === '2' || tile === '3')) {
          const index = Number(tile)
          const lit = this.worldProgress.marketPuzzle || index < this.neonProgress
          const sprite = this.add
            .image((x + 0.5) * CELL, (y + 1) * CELL, this.assets.key(`neon:${index}:${lit ? 1 : 0}`))
            .setOrigin(0.5, 1)
            .setScale(SCALE)
          this.neonSprites.set(index, sprite)
          this.actors.add(sprite)
        } else if (this.map.theme === 'harbor' && tile === '"') {
          const kelp = this.add.image((x + 0.5) * CELL, (y + 1) * CELL, this.assets.key('kelp')).setOrigin(0.5, 1).setScale(SCALE)
          this.actors.add(kelp)
          this.tweens.add({ targets: kelp, angle: { from: -5, to: 5 }, yoyo: true, repeat: -1, duration: 1000, delay: ((x + y) % 6) * 160, ease: 'Sine.inOut' })
        } else if (this.map.theme === 'arcade' && tile === '"') {
          const spark = this.add.image((x + 0.5) * CELL, (y + 0.5) * CELL, this.assets.key('spark')).setScale(SCALE).setAlpha(0)
          this.actors.add(spark)
          this.tweens.add({ targets: spark, alpha: 1, yoyo: true, repeat: -1, duration: 140, repeatDelay: 900, delay: ((x * 5 + y * 3) % 11) * 130 })
        } else if (this.map.theme === 'arcade' && (tile === 'p' || tile === 'q' || tile === 'r')) {
          const index = SWITCH_TILES.indexOf(tile)
          const on = (this.worldProgress.arcadeSwitches & (1 << index)) !== 0
          const sprite = this.add
            .image((x + 0.5) * CELL, (y + 1) * CELL, this.assets.key(`switch:${index}:${on ? 1 : 0}`))
            .setOrigin(0.5, 1)
            .setScale(SCALE)
          this.switchSprites.set(index, sprite)
          this.actors.add(sprite)
        } else if (this.map.theme === 'mountain' && tile === '"') {
          const tuft = this.add.image((x + 0.5) * CELL, (y + 1) * CELL + 1, this.assets.key('tuft')).setOrigin(0.5, 1).setScale(SCALE, SCALE * 0.75)
          this.actors.add(tuft)
          this.tweens.add({ targets: tuft, angle: { from: -4, to: 4 }, yoyo: true, repeat: -1, duration: 900, delay: ((x + y) % 7) * 130, ease: 'Sine.inOut' })
        } else if (this.map.theme === 'mountain' && tile === 'P') {
          const sprite = this.add
            .image((x + 0.5) * CELL, (y + 1) * CELL, this.assets.key(`knot:${this.worldProgress.mountainVines}`))
            .setOrigin(0.5, 1)
            .setScale(SCALE)
          this.knotSprites.push(sprite)
          this.actors.add(sprite)
        } else if (this.map.theme === 'harbor' && (tile === 'a' || tile === 'b')) {
          const on = (this.worldProgress.harborTide & (tile === 'a' ? 1 : 2)) !== 0
          const sprite = this.add
            .image((x + 0.5) * CELL, (y + 1) * CELL, this.assets.key(`lever:${on ? 1 : 0}`))
            .setOrigin(0.5, 1)
            .setScale(SCALE)
          this.leverSprites.set(tile, sprite)
          this.actors.add(sprite)
        }
      }
    })

    if (this.map.theme === 'harbor') {
      // Drifting seagulls and lighthouse beacon glow for maritime atmosphere.
      for (const [startX, y, duration] of [[40, 120, 7200], [520, 410, 8600]] as const) {
        const gull = this.add.image(startX, y, this.assets.key('gull:0')).setScale(SCALE)
        gull.setData('front', 3)
        this.actors.add(gull)
        this.tweens.add({ targets: gull, x: startX + 210, y: y - 26, yoyo: true, repeat: -1, duration, ease: 'Sine.inOut' })
        this.time.addEvent({
          delay: 360,
          loop: true,
          callback: () => gull.setTexture(gull.texture.key === this.assets.key('gull:0') ? this.assets.key('gull:1') : this.assets.key('gull:0')),
        })
      }
      const beacon = this.add.circle(20.5 * CELL, 5.4 * CELL, 18, 0xffe878, 0.35)
      beacon.setData('front', 2)
      this.actors.add(beacon)
      this.tweens.add({ targets: beacon, scale: 1.5, alpha: 0.1, yoyo: true, repeat: -1, duration: 1100, ease: 'Sine.inOut' })
    }

    if (this.map.theme === 'mountain') {
      for (const [x, y, width, duration] of [[60, 260, 260, 9000], [420, 520, 320, 12000], [200, 760, 240, 10500]] as const) {
        const mist = this.add.ellipse(x, y, width, 46, 0xe8f4f0, 0.2)
        mist.setData('front', 3)
        this.actors.add(mist)
        this.tweens.add({ targets: mist, x: x + 180, alpha: 0.45, yoyo: true, repeat: -1, duration, ease: 'Sine.inOut' })
      }
    }

    for (const building of this.map.buildings) {
      const key = this.assets.buildingKey(building)
      const bottom = (building.y + building.h) * CELL
      this.actors.add(this.add.image(building.x * CELL, bottom + 3 * SCALE, key).setOrigin(0, 1).setScale(SCALE))
      if (building.labelKey) {
        const name = t(building.labelKey)
        const x = (building.x + building.w / 2) * CELL
        const text = label(this, x, building.y * CELL + 6, name, { size: 12, color: 0xfff0c8, align: 'center' }).setOrigin(0.5)
        const plate = this.add.rectangle(x, building.y * CELL + 6, Math.max(64, text.width + 16), 22, COLORS.ink, 0.85).setStrokeStyle(2, 0xfff0c8)
        plate.setData('front', 1)
        text.setData('front', 2)
        this.actors.add([plate, text])
        this.plates.push([plate, text])
      }
    }

    if (this.map.id === 'tower') this.buildFloorMarkers()
    const door = this.map.exits.find((exit) => exit.door)
    if (door && this.isExitOpen(door)) {
      // One glowing door across the two tiles in front of the tower.
      const glow = this.add.image((door.x + 1) * CELL, (door.y + 1) * CELL + 3 * SCALE, this.assets.key('towerDoor')).setOrigin(0.5, 1).setScale(SCALE)
      this.actors.add(glow)
      this.tweens.add({ targets: glow, alpha: 0.65, yoyo: true, repeat: -1, duration: 800 })
    }

    for (const exit of this.map.exits) {
      if (exit.door) continue
      if (this.isExitOpen(exit)) {
        const arrow = { left: '‹', right: '›', up: '⌃', down: '⌄' }[exit.toFacing]
        const marker = label(this, (exit.x + 0.5) * CELL, (exit.y + 0.5) * CELL, arrow, {
          size: 18,
          color: COLORS.gold,
          align: 'center',
          stroke: COLORS.ink,
        }).setOrigin(0.5)
        marker.setData('front', 1)
        this.tweens.add({ targets: marker, alpha: 0.4, yoyo: true, repeat: -1, duration: 700 })
        this.actors.add(marker)
      } else {
        const bx = exit.barrierX ?? exit.x
        const by = exit.barrierY ?? exit.y
        const block = this.add.image((bx + 0.5) * CELL, (by + 1) * CELL, this.assets.key('barrier')).setOrigin(0.5, 1).setScale(SCALE)
        this.actors.add(block)
      }
    }

    for (const npc of this.map.npcs) {
      const sprite = this.add
        .sprite((npc.x + 0.5) * CELL, (npc.y + 1) * CELL - 2, personTexture(this, npc.look), `${npc.facing}:0`)
        .setOrigin(0.5, 1)
        .setScale(SCALE)
      this.people.set(npc, sprite)
      this.actors.add(sprite)
      this.tweens.add({ targets: sprite, scaleY: SCALE * 0.96, yoyo: true, repeat: -1, duration: 800 + npc.x * 20 })
    }

    this.hero = this.add.sprite(0, 0, personTexture(this, 'hero'), `${this.position.facing}:0`).setOrigin(0.5, 1).setScale(SCALE)
    this.placeHero()
    this.actors.add(this.hero)
    this.buildBuddy()
    this.sortActors()
  }

  private currentBuddy(): MonsterSave | null {
    const player = app.player
    if (!player?.buddy) return null
    return player.monsters[player.buddy] ?? null
  }

  private overHudControls(screenX: number, screenY: number): boolean {
    if (screenY < SAFE.top + 112 || screenY > BOTTOM - 156) return true
    return screenX < 0 || screenX > WIDTH
  }

  private stopMotionTweens() {
    this.heroMoveTween?.stop()
    this.heroMoveTween = null
    this.buddyMoveTween?.stop()
    this.buddyMoveTween = null
    this.buddyAnimTween?.stop()
    this.buddyAnimTween = null
    this.buddyIdleTween?.stop()
    this.buddyIdleTween = null
    this.buddyIdleTimer?.remove()
    this.buddyIdleTimer = null
    this.buddyGreetTimer?.remove()
    this.buddyGreetTimer = null
    this.buddyTwirling = false
  }

  private buildBuddy() {
    const buddy = this.currentBuddy()
    if (!buddy) return

    const [dx, dy] = DELTA[this.position.facing]
    const [bx, by] = [this.position.x - dx, this.position.y - dy]
    const startX = this.walkable(bx, by) ? bx : this.position.x
    const startY = this.walkable(bx, by) ? by : this.position.y
    this.buddyPos = { x: startX, y: startY, facing: this.position.facing }

    const shadow = this.add.image(0, 0, shadowTexture(this)).setOrigin(0.5, 0.5).setScale(0.75)
    const sprite = this.add
      .image(0, 0, monsterTexture(this, buddy.genome, stageOf(buddy.level), this.position.facing === 'up'))
      .setOrigin(0.5, 46 / SIZE)
      .setScale(1)
    const decor = this.add.image(0, 0, buddyRibbonTexture(this)).setOrigin(0.5, BUDDY_DECOR_ORIGIN_Y).setVisible(false)
    const hit = this.add.rectangle(0, -22, 48, 48, 0x000000, 0).setInteractive({ useHandCursor: true })
    hit.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.free() || this.overHudControls(pointer.worldX, pointer.worldY)) return
      void this.during(() => this.openBuddyMenu())
    })

    const group = this.add.container((startX + 0.5) * CELL, (startY + 1) * CELL - 2, [shadow, sprite, decor, hit])
    // Draws behind the hero whenever sharing the same row or tile.
    group.setData('sortBias', -0.5)
    this.buddyGroup = group
    this.buddySprite = sprite
    this.buddyDecor = decor
    this.actors.add(group)

    this.syncBuddyVisual()
    this.buddyIdleTween = this.tweens.add({
      targets: sprite,
      scaleY: { from: 1, to: 0.94 },
      yoyo: true,
      repeat: -1,
      duration: 760,
      ease: 'Sine.inOut',
    })

    const target: Target = {
      id: 'buddy',
      x: 0,
      y: 0,
      w: 48,
      h: 48,
      enabled: () => Boolean(this.buddyGroup?.active && this.buddyTargetInView && !this.moving && !this.busy),
      press: () => {
        if (this.free()) void this.during(() => this.openBuddyMenu())
      },
    }
    this.buddyTarget = target
    this.addTarget(target)

    const heart = heartLevelOf(bondPointsOf(buddy))
    // Heart 2 unlock: greets with a joyful hop when arriving in town or changing maps.
    if (heart >= 2) {
      this.buddyGreetTimer = this.time.delayedCall(260, () => {
        if (!this.scene.isActive() || !this.buddySprite?.active || !this.buddyGroup?.active || this.moving) return
        this.spawnBuddyEmote('heart')
        this.buddyAnimTween?.stop()
        this.buddyAnimTween = this.tweens.add({
          targets: this.buddySprite,
          y: -10,
          yoyo: true,
          duration: 160,
          ease: 'Quad.out',
          onComplete: () => {
            if (this.buddySprite?.active) this.buddySprite.setY(0)
          },
        })
      })
    }

    // Heart 4 unlock: occasional happy twirl while standing idle.
    if (heart >= 4) {
      this.buddyIdleTimer = this.time.addEvent({
        delay: 7500,
        loop: true,
        callback: () => void this.playIdleTwirl(),
      })
    }
  }

  private syncBuddyVisual() {
    const buddy = this.currentBuddy()
    if (!buddy || !this.buddySprite?.active || !this.buddyDecor?.active || !this.buddyPos) return
    const stage = stageOf(buddy.level)
    const back = this.buddyPos.facing === 'up'
    const flip = this.buddyPos.facing === 'right'
    this.buddySprite.setTexture(monsterTexture(this, buddy.genome, stage, back)).setFlipX(flip)

    const heart = heartLevelOf(bondPointsOf(buddy))
    if (heart >= 3) {
      const pos = buddyDecorOffset(buddy.genome, stage, back, 1, flip)
      this.buddyDecor
        .setTexture(heart >= 5 ? buddyCrownTexture(this) : buddyRibbonTexture(this))
        .setPosition(pos.x, pos.y)
        .setFlipX(flip)
        .setVisible(true)
    } else {
      this.buddyDecor.setVisible(false)
    }
  }

  private syncBuddyTarget() {
    if (!this.buddyTarget || !this.buddyGroup?.active) {
      this.buddyTargetInView = false
      return
    }
    const sx = this.buddyGroup.x + this.world.x - 24
    const sy = this.buddyGroup.y + this.world.y - 46
    this.buddyTarget.x = Math.round(sx)
    this.buddyTarget.y = Math.round(sy)
    this.buddyTargetInView =
      sx >= 0 && sx + 48 <= WIDTH && sy >= SAFE.top + 112 && sy + 48 <= BOTTOM - 156
  }

  private spawnBuddyEmote(emote: BuddyEmote) {
    if (!this.scene.isActive() || !this.buddyGroup?.active) return
    const buddy = this.currentBuddy()
    const anchorY = buddy && this.buddyPos ? spriteHeadAnchor(buddy.genome, stageOf(buddy.level), this.buddyPos.facing === 'up').dy : -34
    const icon = this.add
      .image(this.buddyGroup.x, this.buddyGroup.y + anchorY - 10, buddyEmoteTexture(this, emote))
      .setOrigin(0.5, 1)
      .setScale(1.5)
    icon.setData('front', 3)
    this.actors.add(icon)
    this.sortActors()
    this.tweens.add({
      targets: icon,
      y: icon.y - 16,
      alpha: { from: 1, to: 0 },
      delay: 420,
      duration: 420,
      ease: 'Quad.out',
      onComplete: () => {
        if (icon.active) icon.destroy()
      },
    })
  }

  private spawnWalkStar(x: number, y: number) {
    if (!this.scene.isActive() || !this.actors?.active) return
    const star = this.add
      .image(x + Phaser.Math.Between(-8, 8), y - Phaser.Math.Between(6, 18), buddyStarTexture(this))
      .setOrigin(0.5)
      .setScale(1)
    star.setData('front', 1)
    this.actors.add(star)
    this.sortActors()
    this.tweens.add({
      targets: star,
      y: star.y - 12,
      alpha: 0,
      duration: 520,
      ease: 'Quad.out',
      onComplete: () => {
        if (star.active) star.destroy()
      },
    })
  }

  private async playIdleTwirl() {
    if (this.buddyTwirling || !this.free() || !this.buddySprite?.active || !this.buddyPos) return
    const buddy = this.currentBuddy()
    if (!buddy || heartLevelOf(bondPointsOf(buddy)) < 4) return
    this.buddyTwirling = true
    const original = this.buddyPos.facing
    const spin: Facing[] = ['left', 'up', 'right', 'down', original]
    try {
      for (const facing of spin) {
        if (!this.scene.isActive() || !this.buddySprite?.active || !this.free()) break
        this.buddyPos.facing = facing
        this.syncBuddyVisual()
        await wait(this, 105)
      }
    } finally {
      if (this.buddyPos && this.buddySprite?.active) {
        this.buddyPos.facing = original
        this.syncBuddyVisual()
      }
      this.buddyTwirling = false
    }
  }

  private playPersonalityReaction(personality: PersonalityId, kind: 'pet' | 'snack'): Promise<void> {
    const sprite = this.buddySprite
    const decor = this.buddyDecor
    if (!this.scene.isActive() || !sprite?.active) return Promise.resolve()
    this.spawnBuddyEmote(kind === 'snack' ? 'food' : PERSONALITY_EMOTE[personality])
    sound.play(kind === 'snack' ? 'heal' : 'confirm')

    this.buddyAnimTween?.stop()
    const targets = decor?.active && decor.visible ? [sprite, decor] : [sprite]
    const resetPos = () => {
      if (sprite.active) sprite.setPosition(0, 0).setAngle(0).setScale(1, 1)
      if (this.scene.isActive()) this.syncBuddyVisual()
    }

    return new Promise((done) => {
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        this.buddyAnimTween = null
        resetPos()
        done()
      }
      const config: Phaser.Types.Tweens.TweenBuilderConfig =
        personality === 'lively'
          ? { targets, y: '-=12', yoyo: true, repeat: 1, duration: 170, ease: 'Quad.out' }
          : personality === 'shy'
            ? { targets, x: '+=4', yoyo: true, repeat: 2, duration: 110, ease: 'Sine.inOut' }
            : personality === 'foodie'
              ? { targets: sprite, scaleX: 1.12, scaleY: 0.88, yoyo: true, repeat: 1, duration: 160, ease: 'Sine.inOut' }
              : personality === 'proud'
                ? { targets, y: '-=8', yoyo: true, duration: 240, ease: 'Back.out' }
                : personality === 'sleepy'
                  ? { targets: sprite, angle: { from: -6, to: 6 }, yoyo: true, repeat: 1, duration: 220, ease: 'Sine.inOut' }
                  : { targets, y: '-=8', yoyo: true, duration: 190, ease: 'Sine.out' }
      this.buddyAnimTween = this.tweens.add({ ...config, onComplete: finish, onStop: finish })
    })
  }

  private seenHeartOf(monsterId: string): HeartLevel {
    return this.worldProgress.heartsSeen[monsterId] ?? 1
  }

  private async celebrateHeartUp(buddy: MonsterSave, level: HeartLevel) {
    this.worldProgress = updateWorld(app.player?.id, (progress) => {
      const prev = progress.heartsSeen[buddy.id] ?? 1
      if (level > prev) progress.heartsSeen[buddy.id] = level
    })
    this.syncBuddyVisual()
    if (this.buddyGroup?.active) {
      burst(this, this.buddyGroup.x + this.world.x, this.buddyGroup.y + this.world.y - 24, 'heal', 90)
    }
    sound.play('level')
    if (level >= 4 && !this.buddyIdleTimer) {
      this.buddyIdleTimer = this.time.addEvent({
        delay: 7500,
        loop: true,
        callback: () => void this.playIdleTwirl(),
      })
    }
    const unlockKey = `buddyUnlock_${level}` as TextKey
    await say(this, t('buddyHeartUp', { name: displayNameOf(buddy), hearts: heartsBar(level), unlock: t(unlockKey) }))
  }

  private async openBuddyMenu() {
    const buddy = this.currentBuddy()
    if (!buddy || !this.scene.isActive()) return
    const today = dayOf(Date.now())
    const daily = bondToday(buddy.bond, today)
    const prevLevel = heartLevelOf(bondPointsOf(buddy))
    const name = displayNameOf(buddy)
    const title = `${name}  ${heartsBar(prevLevel)}`
    const choice = await choose<'pet' | 'snack' | 'memories' | null>(this, title, [
      { id: 'buddy-pet', text: t('buddyPet'), value: 'pet', fill: 0xffe4ec },
      { id: 'buddy-snack', text: daily.snack ? t('buddySnackDone') : t('buddySnack'), value: 'snack', fill: daily.snack ? COLORS.panelShade : 0xfff0c8 },
      { id: 'buddy-memories', text: t('buddyMemories'), value: 'memories', fill: 0xd8ecff },
      { id: 'cancel', text: t('cancel'), value: null },
    ])
    if (!choice || !this.scene.isActive()) return
    if (choice === 'memories') {
      this.stopMotionTweens()
      goTo(this, 'memories', { monsterId: buddy.id, from: 'town' })
      return
    }

    const shouldSend = choice === 'pet' ? daily.pets < DAILY_PET_CAP : !daily.snack
    const request = shouldSend
      ? app.post(`/api/monsters/${buddy.id}/bond`, { kind: choice }).catch(() => {})
      : Promise.resolve()
    const personality = personalityOf(buddy.genome)
    await Promise.all([request, this.playPersonalityReaction(personality, choice)])
    if (!this.scene.isActive()) return

    await say(this, buddyReactionLine(personality, choice, getLanguage()))
    if (!this.scene.isActive()) return

    const updated = this.currentBuddy()
    const nextLevel = updated ? heartLevelOf(bondPointsOf(updated)) : prevLevel
    if (updated && nextLevel > this.seenHeartOf(updated.id)) {
      await this.celebrateHeartUp(updated, nextLevel)
    }
  }

  /** Floor numbers, a tick on floors passed in this run and an arrow over the next guard. */
  private buildFloorMarkers() {
    const current = app.player?.towerFloor ?? 0
    for (const npc of this.map.npcs) {
      if (npc.talk.kind !== 'trainer') continue
      const floor = towerFloorIndex(npc.talk.id)
      const x = (npc.x + 0.5) * CELL
      const tag = label(this, 2 * CELL, (npc.y + 0.5) * CELL, `${floor + 1}F${floor < current ? ' ✓' : ''}`, {
        size: 16,
        color: floor < current ? 0x80f0a0 : floor === current ? COLORS.gold : 0xc8cce0,
        stroke: COLORS.ink,
      }).setOrigin(0.5)
      tag.setData('front', 1)
      this.actors.add(tag)
      if (floor !== current) continue
      const arrow = label(this, x, (npc.y - 0.45) * CELL, '▼', { size: 16, color: COLORS.gold, stroke: COLORS.ink, align: 'center' }).setOrigin(0.5)
      arrow.setData('front', 2)
      this.tweens.add({ targets: arrow, y: arrow.y + 6, yoyo: true, repeat: -1, duration: 420 })
      this.actors.add(arrow)
    }
  }

  private sortActors() {
    if (!this.actors?.active) return
    const depth = (object: Phaser.GameObjects.GameObject) => {
      const front = object.getData('front') as number | undefined
      if (front) return 1e6 + front
      const base = (object.getData('sortY') as number | undefined) ?? (object as Phaser.GameObjects.Image).y
      return base + ((object.getData('sortBias') as number | undefined) ?? 0)
    }
    this.actors.list.sort((a, b) => depth(a) - depth(b))
  }

  private placeHero() {
    this.hero.setPosition((this.position.x + 0.5) * CELL, (this.position.y + 1) * CELL - 2)
  }

  private follow() {
    const maxX = Math.max(0, this.map.width * CELL - WIDTH)
    const maxY = Math.max(0, this.map.height * CELL - HEIGHT)
    const x = Phaser.Math.Clamp(this.hero.x - WIDTH / 2, 0, maxX)
    const y = Phaser.Math.Clamp(this.hero.y - HEIGHT * 0.45, 0, maxY)
    this.world.setPosition(-Math.round(x), -Math.round(y))
    // A building name that scrolls under the top buttons is hidden instead of peeking out around them.
    for (const [plate, text] of this.plates) {
      const hidden = (plate as Phaser.GameObjects.Rectangle).y - 11 + this.world.y < SAFE.top + 108
      for (const object of [plate, text]) (object as Phaser.GameObjects.Rectangle).setVisible(!hidden)
    }
    this.syncBuddyTarget()
  }

  private buildHud() {
    const g = this.add.graphics()
    g.fillStyle(0x0c1410, 0.35).fillRect(0, BOTTOM - 156, WIDTH, HEIGHT - BOTTOM + 156)
    const top = SAFE.top + 8
    const menu = button(this, { id: 'menu', x: 6, y: top, w: 124, h: 48, onPress: () => goTo(this, 'menu') })
    const showBackupDot = Boolean(app.player && !app.player.hasBackup && Object.keys(app.player.monsters).length >= 3)
    const rawName = app.player?.name ?? ''
    const name = label(this, 10, 0, rawName, { size: 14 })
    const maxNameW = showBackupDot ? 96 : 106
    if (name.width > maxNameW) {
      const chars = [...rawName]
      while (chars.length > 1) {
        chars.pop()
        name.setText(`${chars.join('')}…`)
        if (name.width <= maxNameW) break
      }
    }
    const coins = label(this, 10, 0, t('coins', { n: app.player?.coins ?? 0 }), { size: 14, color: 0x8a6400 })
    // Text height depends on the device zoom, so the two lines are centred from their measured size.
    name.setY(Math.round((48 - name.height - coins.height) / 2))
    coins.setY(name.y + name.height)
    menu.container.add([name, coins])
    if (showBackupDot) {
      const dot = this.add.graphics()
      dot.fillStyle(COLORS.ink).fillCircle(116, 10, 6)
      dot.fillStyle(COLORS.accent).fillCircle(116, 10, 4)
      menu.container.add(dot)
    }
    button(this, { id: 'party', x: 138, y: top, w: 80, h: 48, size: 14, text: t('party'), onPress: () => goTo(this, 'party') })
    button(this, { id: 'dex', x: 222, y: top, w: 76, h: 48, size: 14, text: t('dex'), onPress: () => goTo(this, 'dex') })
    muteButton(this, 304, top)

    // Current area badge, right-aligned under the top bar so it never collides with quests or map controls.
    const placeText = label(this, WIDTH - 14, top + 60, t(this.map.nameKey), {
      size: 14,
      color: 0xfff4d0,
      align: 'right',
    }).setDepth(11)
    const badgeW = Math.min(200, Math.max(82, placeText.width + 18))
    this.add
      .rectangle(WIDTH - 6 - badgeW / 2, top + 60 + placeText.height / 2, badgeW, placeText.height + 8, COLORS.ink, 0.85)
      .setStrokeStyle(2, COLORS.gold)
      .setDepth(10)

    if (this.map.id === 'tower') {
      const floor = (app.player?.towerFloor ?? 0) + 1
      this.add.rectangle(6, top + 108, WIDTH - 12, 48, COLORS.ink, 0.88).setOrigin(0).setStrokeStyle(2, COLORS.gold).setDepth(10)
      const head = label(this, WIDTH / 2, 0, t('towerFloorHud', { n: floor, total: TOWER_FLOORS.length }), { size: 14, color: COLORS.gold, align: 'center' }).setDepth(11)
      const rule = label(this, WIDTH / 2, 0, t('towerRuleHud'), { size: 14, color: 0xfff4d0, align: 'center' }).setDepth(11)
      head.setY(Math.round(top + 108 + (48 - head.height - rule.height) / 2))
      rule.setY(head.y + head.height)
    }

    dpad(this, 8, BOTTOM - 150, {
      hold: (direction, down) => this.hold(direction, down),
      tap: (direction) => this.free() && this.step(direction),
    })
    button(this, { id: 'a', x: 286, y: BOTTOM - 120, w: 66, h: 66, size: 24, text: 'A', fill: COLORS.gold, onPress: () => void this.interact() })
    const scan = button(this, {
      id: 'scan',
      x: 154,
      y: BOTTOM - 68,
      w: 128,
      h: 60,
      size: 20,
      text: '',
      fill: COLORS.accent,
      onPress: () => goTo(this, 'scan'),
    })
    scan.label!.setText(t('scan')).setColor('#ffffff').setX(81)
    const icon = this.add.graphics()
    drawPanel(icon, 10, 18, 24, 24, 0xffffff, COLORS.ink)
    icon.fillStyle(COLORS.ink).fillRect(15, 23, 5, 5).fillRect(24, 23, 5, 5).fillRect(15, 32, 5, 5).fillRect(24, 32, 3, 3)
    scan.container.add(icon)
    if (app.player && !hasCaught(app.player)) {
      // Sits in the open gap between the d-pad and A button above Scan; stays below dialogs (depth 0) and non-interactive.
      const arrow = label(this, 154 + 64, BOTTOM - 96, '▼', {
        size: 28,
        color: COLORS.gold,
        align: 'center',
        stroke: COLORS.ink,
      }).setOrigin(0.5)
      this.tweens.add({ targets: arrow, y: BOTTOM - 88, yoyo: true, repeat: -1, duration: 420, ease: 'Sine.inOut' })
    }

    const statuses = app.player ? questStatuses(app.player, dayOf(Date.now())) : []
    const doneQuests = statuses.filter((quest) => quest.done).length
    const allQuestsDone = statuses.length > 0 && doneQuests >= statuses.length
    button(this, {
      id: 'quests',
      x: 6,
      y: top + 54,
      w: 124,
      h: 48,
      size: 14,
      text: allQuestsDone ? t('questsDone') : t('questsBtn', { done: doneQuests, total: QUEST_COUNT }),
      fill: allQuestsDone ? 0xd8f5d0 : COLORS.panel,
      onPress: () => goTo(this, 'quests'),
    })
  }

  private showBanner(name: string) {
    const y = SAFE.top + 138
    const body = label(this, WIDTH / 2, y, name, { size: 18, color: COLORS.gold, align: 'center', stroke: COLORS.ink }).setOrigin(0.5).setDepth(61)
    const back = this.add
      .rectangle(WIDTH / 2, y, Math.min(WIDTH - 40, Math.max(180, body.width + 44)), 36, COLORS.ink, 0.9)
      .setStrokeStyle(2, COLORS.gold)
      .setDepth(60)
    this.tweens.add({
      targets: [back, body],
      alpha: 0,
      delay: 1400,
      duration: 450,
      onComplete: () => {
        back.destroy()
        body.destroy()
      },
    })
  }

  private travelTo(map: MapId, x: number, y: number, facing: Facing) {
    this.busy = true
    this.held = []
    this.stopMotionTweens()
    localStorage.setItem(POSITION_KEY, JSON.stringify({ map, x, y, facing } satisfies Position))
    goTo(this, 'town', { banner: true })
  }

  private step(direction: Facing) {
    this.position.facing = direction
    const [dx, dy] = DELTA[direction]
    const prevX = this.position.x
    const prevY = this.position.y
    const x = prevX + dx
    const y = prevY + dy
    const door = this.exitAt(x, y)
    if (door?.door) {
      this.hero.setFrame(`${direction}:0`)
      this.held = []
      void this.during(() => this.openDoor(door))
      return
    }
    if (!this.walkable(x, y)) {
      this.hero.setFrame(`${direction}:0`)
      const blocked = this.barrierAt(x, y)
      if (blocked) {
        this.held = []
        void this.during(() => say(this, this.lockedText(blocked)))
      }
      return
    }
    this.moving = true
    this.position.x = x
    this.position.y = y
    this.stride = 1 - this.stride
    this.hero.setFrame(`${direction}:${1 + this.stride}`)

    if (this.buddyGroup?.active && this.buddyPos) {
      if (this.buddyPos.x === prevX && this.buddyPos.y === prevY) {
        // Shared the same tile after loading next to a wall: stay on the vacated tile so hero and buddy separate cleanly.
        this.buddyPos.facing = direction
        this.syncBuddyVisual()
      } else {
        const oldPx = this.buddyGroup.x
        const oldPy = this.buddyGroup.y
        const bf: Facing =
          prevX > this.buddyPos.x
            ? 'right'
            : prevX < this.buddyPos.x
              ? 'left'
              : prevY < this.buddyPos.y
                ? 'up'
                : 'down'
        this.buddyPos = { x: prevX, y: prevY, facing: bf }
        this.syncBuddyVisual()
        const buddy = this.currentBuddy()
        if (buddy && heartLevelOf(bondPointsOf(buddy)) >= 5 && Math.random() < 0.45) {
          this.spawnWalkStar(oldPx, oldPy)
        }
        this.buddyMoveTween?.stop()
        this.buddyMoveTween = this.tweens.add({
          targets: this.buddyGroup,
          x: (prevX + 0.5) * CELL,
          y: (prevY + 1) * CELL - 2,
          duration: STEP_MS,
          onComplete: () => {
            this.buddyMoveTween = null
          },
        })
      }
    }

    this.heroMoveTween?.stop()
    this.heroMoveTween = this.tweens.add({
      targets: this.hero,
      x: (x + 0.5) * CELL,
      y: (y + 1) * CELL - 2,
      duration: STEP_MS,
      onUpdate: () => {
        if (!this.scene.isActive() || !this.hero?.active) return
        this.follow()
        this.sortActors()
      },
      onComplete: () => {
        this.heroMoveTween = null
        if (!this.scene.isActive() || !this.hero?.active) return
        this.arrive()
      },
    })
  }

  private arrive() {
    this.moving = false
    localStorage.setItem(POSITION_KEY, JSON.stringify(this.position))
    if (!this.held.length) this.hero.setFrame(`${this.position.facing}:0`)

    const exit = this.exitAt(this.position.x, this.position.y)
    if (exit) {
      if (this.isExitOpen(exit)) {
        const floor = app.player?.towerFloor ?? 0
        const leave = () => this.travelTo(exit.to, exit.toX, exit.toY, exit.toFacing)
        if (this.map.id !== 'tower' || floor === 0) leave()
        else void this.during(() => say(this, t('towerLeave', { n: floor + 1 }))).then(leave)
      } else {
        void this.during(() => say(this, this.lockedText(exit)))
      }
      return
    }

    if (this.map.grid[this.position.y]?.[this.position.x] !== this.map.encounterTile) return
    sound.play('step')
    if (Math.random() < ENCOUNTER_CHANCE) {
      void this.battle(this.map.region ? { type: 'grass', region: this.map.region } : { type: 'grass' })
    }
  }

  private async during(task: () => Promise<unknown>) {
    this.busy = true
    this.held = []
    try {
      await task()
    } catch (error) {
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
    } finally {
      this.busy = false
    }
    if (app.incomingInvite) void this.checkIncomingInvite()
  }

  private async battle(source: BattleSource) {
    await this.during(async () => {
      const close = this.openModal()
      try {
        await app.startBattle(source)
      } catch (error) {
        close()
        throw error
      }
      await encounterTransition(this)
      this.scene.start('battle')
    })
  }

  private syncNeonSprites() {
    for (const [index, sprite] of this.neonSprites) {
      const lit = this.worldProgress.marketPuzzle || index < this.neonProgress
      sprite.setTexture(this.assets.key(`neon:${index}:${lit ? 1 : 0}`))
    }
  }

  private async touchNeon(index: number) {
    if (this.worldProgress.marketPuzzle) {
      await say(this, t('marketNeonAlready'))
      return
    }
    if (index === this.neonProgress) {
      this.neonProgress += 1
      this.syncNeonSprites()
      const sprite = this.neonSprites.get(index)!
      this.tweens.add({ targets: sprite, scale: SCALE * 1.3, yoyo: true, duration: 160 })
      if (this.neonProgress === 4) {
        this.worldProgress = updateWorld(app.player?.id, (progress) => {
          progress.marketPuzzle = true
        })
        this.paintFloors()
        this.floor.setTexture(this.assets.key('ground'))
        sound.play('level')
        await say(this, t('marketNeonDone'))
      } else {
        sound.play('confirm')
        await say(this, t('marketNeonLit', { stall: t(STALL_KEYS[index]!), n: this.neonProgress }))
      }
    } else {
      this.neonProgress = 0
      this.syncNeonSprites()
      sound.play('cancel')
      this.cameras.main.shake(260, 0.012)
      for (const sprite of this.neonSprites.values()) {
        sprite.setTint(0xff3030)
        this.tweens.add({ targets: sprite, angle: { from: -9, to: 9 }, yoyo: true, repeat: 3, duration: 70, onComplete: () => sprite.setAngle(0).clearTint() })
      }
      await say(this, t('marketNeonWrong'))
    }
  }

  /** Applies a lever, switch or vine knot and redraws what it moves. */
  private useMechanism(tile: string) {
    this.worldProgress = updateWorld(app.player?.id, (progress) => {
      Object.assign(progress, operate(tile, progress))
    })
    const { harborTide, arcadeSwitches, mountainVines } = this.worldProgress
    for (const [lever, sprite] of this.leverSprites) sprite.setTexture(this.assets.key(`lever:${harborTide & (lever === 'a' ? 1 : 2) ? 1 : 0}`))
    for (const [index, sprite] of this.switchSprites) sprite.setTexture(this.assets.key(`switch:${index}:${arcadeSwitches & (1 << index) ? 1 : 0}`))
    for (const sprite of this.knotSprites) sprite.setTexture(this.assets.key(`knot:${mountainVines}`))
    this.paintFloors()
    this.floor.setTexture(this.assets.key('ground'))
  }

  private async pullLever(lever: 'a' | 'b') {
    this.useMechanism(lever)
    const on = (this.worldProgress.harborTide & (lever === 'a' ? 1 : 2)) !== 0
    sound.play(on ? 'confirm' : 'cancel')
    await say(this, t(lever === 'a' ? (on ? 'harborLeverAOn' : 'harborLeverAOff') : on ? 'harborLeverBOn' : 'harborLeverBOff'))
  }

  private async useCircuit(tile: string) {
    this.useMechanism(tile)
    const power = arcadePower(this.worldProgress.arcadeSwitches)
    const live = CIRCUIT_KEYS.filter((_, circuit) => power & (1 << circuit)).map((key) => t(key))
    sound.play(live.length === CIRCUIT_KEYS.length ? 'level' : 'confirm')
    const status = live.length ? t('circuitsOn', { list: live.join(t('listComma')) }) : t('circuitsOff')
    const intro = tile === 'R' ? t('arcadeReset') : tile === 'M' ? t('arcadeBreaker') : t('arcadeSwitch', { n: SWITCH_TILES.indexOf(tile as 'p') + 1 })
    await say(this, `${intro}\n${status}`)
  }

  private async touchKnot() {
    this.useMechanism('P')
    sound.play('confirm')
    this.cameras.main.shake(200, 0.006)
    await say(this, t('vineMoved', { n: this.worldProgress.mountainVines + 1 }))
  }

  private async interactSign(sign: { key: TextKey; fastTravel?: boolean }) {
    if (!sign.fastTravel) {
      await say(this, t(sign.key))
      return
    }
    // The tower has no sign of its own: its door is the only way in.
    const targets = (Object.keys(MAPS) as MapId[]).filter(
      (id) => id !== this.map.id && MAPS[id].signs.some((entry) => entry.fastTravel) && this.worldProgress.visited.includes(id) && canEnterMap(MAPS[id]),
    )
    if (targets.length === 0) {
      await say(this, t(sign.key))
      return
    }
    const destination = await choose<MapId | null>(this, t('travelAsk', { sign: t(sign.key) }), [
      ...targets.map((id) => ({ id: `travel-${id}`, text: t('travelGo', { place: t(MAPS[id].nameKey) }), value: id as MapId | null, fill: COLORS.gold })),
      { id: 'cancel', text: t('cancel'), value: null },
    ])
    if (destination) {
      const dest = MAPS[destination]
      this.travelTo(destination, dest.spawn.x, dest.spawn.y, dest.spawn.facing)
    }
  }

  private async interact() {
    if (this.busy || this.moving) return
    const [dx, dy] = DELTA[this.position.facing]
    const x = this.position.x + dx
    const y = this.position.y + dy

    const door = this.exitAt(x, y)
    if (door?.door) return this.during(() => this.openDoor(door))

    const barrier = this.barrierAt(x, y)
    if (barrier) return this.during(() => say(this, this.lockedText(barrier)))

    const sign = this.map.signs.find((entry) => entry.x === x && entry.y === y)
    if (sign) return this.during(() => this.interactSign(sign))

    if (this.map.secret && this.map.secret.x === x && this.map.secret.y === y) {
      sound.play('confirm')
      return this.during(() => say(this, t(this.map.secret!.key)))
    }

    const tile = this.map.grid[y]?.[x]
    if (this.map.theme === 'market' && (tile === '0' || tile === '1' || tile === '2' || tile === '3')) {
      return this.during(() => this.touchNeon(Number(tile)))
    }
    if (this.map.theme === 'market' && tile === 'G' && !this.worldProgress.marketPuzzle) {
      return this.during(() => say(this, t('marketShutterLocked')))
    }
    if (this.map.theme === 'harbor' && (tile === 'a' || tile === 'b')) {
      return this.during(() => this.pullLever(tile))
    }
    if (this.map.theme === 'arcade' && tile && 'pqrRM'.includes(tile)) {
      return this.during(() => this.useCircuit(tile))
    }
    if (this.map.theme === 'arcade' && tile && 'ijk'.includes(tile) && !isPassageOpen(tile, this.worldProgress)) {
      return this.during(() => say(this, t('shutterLocked', { line: t(CIRCUIT_KEYS['ijk'.indexOf(tile)]!) })))
    }
    if (this.map.theme === 'mountain' && tile === 'P') {
      return this.during(() => this.touchKnot())
    }
    if (this.map.theme === 'mountain' && tile && 'xyz'.includes(tile) && !isPassageOpen(tile, this.worldProgress)) {
      return this.during(() => say(this, t('vineBlocked', { n: 'xyz'.indexOf(tile) + 1 })))
    }

    const npc = this.npcAt(x, y)
    if (!npc) {
      if (this.currentBuddy()) return this.during(() => this.openBuddyMenu())
      return
    }
    const sprite = this.people.get(npc)!
    const back: Record<Facing, Facing> = { up: 'down', down: 'up', left: 'right', right: 'left' }
    sprite.setFrame(`${back[this.position.facing]}:0`)
    sound.play('confirm')
    const talk = npc.talk
    const ended = Boolean(app.player && heroTitle(app.player))
    if (talk.kind === 'say') return this.during(() => say(this, t((ended && AFTER_ENDING[talk.key]) || talk.key)))
    if (talk.kind === 'tower') return goTo(this, 'lobby')
    if (talk.kind === 'shop') return goTo(this, 'shop')
    if (talk.kind === 'heal') {
      return this.during(async () => {
        const floor = app.player?.towerFloor ?? 0
        const ask = floor > 0 ? t('healTowerAsk', { n: floor + 1 }) : t(ended ? 'healAskAfter' : 'healAsk')
        if (!(await confirm(this, ask))) return
        await app.post('/api/heal')
        sound.play('heal')
        this.healSparkles()
        await say(this, t('healDone'))
      })
    }
    const floor = towerFloorIndex(talk.id)
    const current = app.player?.towerFloor ?? 0
    if (floor > current) return this.during(() => say(this, t('e_floor_locked')))
    if (floor >= 0 && floor < current) return this.during(() => say(this, t('towerPassed')))
    const beaten = Boolean(app.player?.trainersBeaten.includes(talk.id))
    const guardian = GUARDIAN_LINES[talk.id]
    const afterPrompt = ended ? AFTER_ENDING_PROMPTS[talk.id] : undefined
    const promptText = guardian ? t(beaten ? guardian.after : guardian.before) : t(afterPrompt ?? (beaten ? 'trainerAgain' : 'trainerAsk'), { name: trainerName(talk.id) })
    const accepted = await choose(this, promptText, [
      { id: 'yes', text: t('yes'), value: true },
      { id: 'cancel', text: t('no'), value: false },
    ])
    if (accepted) await this.battle({ type: 'trainer', id: talk.id })
    else toast(this, '…')
  }

  private healSparkles() {
    const x = this.hero.x + this.world.x
    const y = this.hero.y + this.world.y - 20
    for (let i = 0; i < 14; i++) {
      const spark = this.add.rectangle(x + Phaser.Math.Between(-22, 22), y + Phaser.Math.Between(-10, 24), 4, 4, 0x8fffb0)
      this.tweens.add({ targets: spark, y: spark.y - 40, alpha: 0, delay: i * 45, duration: 600, onComplete: () => spark.destroy() })
    }
  }
}
