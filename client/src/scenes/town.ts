import Phaser from 'phaser'
import { QUEST_COUNT, TRAINERS, dayOf, marksOf, questStatuses, regionOpen, type BattleSource, type RegionId } from '@qrm/shared'
import { app } from '../app.ts'
import { MAPS, SPAWN, isTileWalkable, type Exit, type MapDef, type MapId, type Npc } from '../art/map.ts'
import { personTexture, type Facing } from '../art/people.ts'
import { TILE, buildMapAssets, paintGround, type MapAssets } from '../art/tiles.ts'
import { sound } from '../audio.ts'
import { errorText, t, trainerName, type TextKey } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { loadWorld, updateWorld, type WorldProgress } from '../progress.ts'
import { BOTTOM, BaseScene, HEIGHT, SAFE, WIDTH, type Pad } from '../ui/base.ts'
import { choose, confirm, say, toast } from '../ui/dialog.ts'
import { dpad } from '../ui/dpad.ts'
import { encounterTransition } from '../ui/fx.ts'
import { finishRestoredUi } from '../ui/restore.ts'
import { fadeIn, goTo, muteButton } from '../ui/screen.ts'
import { playStory, showMarkCeremony } from '../ui/story.ts'
import { COLORS, button, drawPanel, label } from '../ui/widgets.ts'

const SCALE = 2
const CELL = TILE * SCALE
const STEP_MS = 170
const ENCOUNTER_CHANCE = 0.12
const POSITION_KEY = 'qrm.position'
const DELTA: Record<Facing, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
const HELD_KEYS: Record<string, Facing> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' }
const STALL_KEYS: readonly TextKey[] = ['stallGrill', 'stallSweets', 'stallGames', 'stallTea']
const FAST_TRAVEL_MAPS: readonly MapId[] = ['town', 'market', 'harbor']

const STORIES: Record<string, readonly TextKey[]> = {
  townIntro: ['story_town_1', 'story_town_2', 'story_town_3', 'story_town_4', 'story_town_5'],
  marketEnter: ['story_market_in_1', 'story_market_in_2', 'story_market_in_3', 'story_market_in_4', 'story_market_in_5'],
  marketClear: ['story_market_out_1', 'story_market_out_2', 'story_market_out_3', 'story_market_out_4', 'story_market_out_5'],
  harborEnter: ['story_harbor_in_1', 'story_harbor_in_2', 'story_harbor_in_3', 'story_harbor_in_4', 'story_harbor_in_5'],
  harborClear: ['story_harbor_out_1', 'story_harbor_out_2', 'story_harbor_out_3', 'story_harbor_out_4', 'story_harbor_out_5'],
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

/** Renders any overworld map (town, Night Market, Old Harbor). Scene key stays `town`. */
export class TownScene extends BaseScene {
  private map!: MapDef
  private assets!: MapAssets
  private worldProgress!: WorldProgress
  private position!: Position
  private floor!: Phaser.GameObjects.Image
  private hero!: Phaser.GameObjects.Sprite
  private world!: Phaser.GameObjects.Container
  private actors!: Phaser.GameObjects.Container
  private people = new Map<Npc, Phaser.GameObjects.Sprite>()
  private neonSprites = new Map<number, Phaser.GameObjects.Image>()
  private leverSprites = new Map<'a' | 'b', Phaser.GameObjects.Image>()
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
    this.people.clear()
    this.neonSprites.clear()
    this.leverSprites.clear()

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
    if (data?.banner) this.showBanner(t(this.map.nameKey))

    const onDown = (event: KeyboardEvent) => {
      if (!event.repeat) this.hold(HELD_KEYS[event.key], true)
    }
    const onUp = (event: KeyboardEvent) => this.hold(HELD_KEYS[event.key], false)
    const release = () => (this.held = [])
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', release)
    this.onShutdown(() => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', release)
      this.assets.release()
    })

    void this.runStartupEvents()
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

    const seen = (id: string) => this.worldProgress.storiesSeen.includes(id)
    const markSeen = (id: string) => {
      this.worldProgress = updateWorld(player.id, (progress) => {
        if (!progress.storiesSeen.includes(id)) progress.storiesSeen.push(id)
      })
    }

    if (this.map.id === 'town' && regionOpen(player, 'market') && !seen('townIntro')) {
      markSeen('townIntro')
      await this.during(() => playStory(this, STORIES.townIntro!))
      return
    }

    if (this.map.id === 'market') {
      if (!seen('marketEnter')) {
        markSeen('marketEnter')
        await this.during(() => playStory(this, STORIES.marketEnter!))
        if (!this.scene.isActive()) return
      }
      const earned = marksOf(player)
      if (earned.includes('market') && !this.worldProgress.marksShown.includes('market')) {
        await this.celebrateMark('market', 'marketClear', earned)
      }
      return
    }

    if (this.map.id === 'harbor') {
      if (!seen('harborEnter')) {
        markSeen('harborEnter')
        await this.during(() => playStory(this, STORIES.harborEnter!))
        if (!this.scene.isActive()) return
      }
      const earned = marksOf(player)
      if (earned.includes('harbor') && !this.worldProgress.marksShown.includes('harbor')) {
        await this.celebrateMark('harbor', 'harborClear', earned)
      }
    }
  }

  private async celebrateMark(region: RegionId, storyId: string, earned: RegionId[]) {
    this.worldProgress = updateWorld(app.player?.id, (progress) => {
      if (!progress.marksShown.includes(region)) progress.marksShown.push(region)
      if (!progress.storiesSeen.includes(storyId)) progress.storiesSeen.push(storyId)
    })
    await this.during(async () => {
      await playStory(this, STORIES[storyId]!)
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
    if (!exit.to || !MAPS[exit.to]) return false
    if (!exit.requires) return true
    return Boolean(app.player && regionOpen(app.player, exit.requires))
  }

  private barrierAt(x: number, y: number): Exit | undefined {
    return this.map.exits.find((exit) => !this.isExitOpen(exit) && (exit.barrierX ?? exit.x) === x && (exit.barrierY ?? exit.y) === y)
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

  private paintFloors() {
    paintGround(this, this.assets, this.map, 'ground', 0, this.worldProgress)
    paintGround(this, this.assets, this.map, 'ground2', 1, this.worldProgress)
  }

  private buildWorld() {
    this.paintFloors()
    this.floor = this.add.image(0, 0, this.assets.key('ground')).setOrigin(0).setScale(SCALE)
    if (this.map.theme === 'town' || this.map.theme === 'harbor') {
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

    for (const building of this.map.buildings) {
      const key = this.assets.buildingKey(building)
      const bottom = (building.y + building.h) * CELL
      this.actors.add(this.add.image(building.x * CELL, bottom + 3 * SCALE, key).setOrigin(0, 1).setScale(SCALE))
      if (building.labelKey) {
        const name = t(building.labelKey)
        const x = (building.x + building.w / 2) * CELL
        const plate = this.add.rectangle(x, building.y * CELL + 6, Math.max(64, name.length * 14 + 24), 22, COLORS.ink, 0.85).setStrokeStyle(2, 0xfff0c8)
        const text = label(this, x, building.y * CELL + 6, name, { size: 12, color: 0xfff0c8, align: 'center' }).setOrigin(0.5)
        plate.setData('front', 1)
        text.setData('front', 2)
        this.actors.add([plate, text])
      }
    }

    for (const exit of this.map.exits) {
      if (this.isExitOpen(exit)) {
        const arrow = exit.x === 0 ? '‹' : exit.x === this.map.width - 1 ? '›' : exit.y === 0 ? '⌃' : '⌄'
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
    this.sortActors()
  }

  private sortActors() {
    const depth = (object: Phaser.GameObjects.GameObject) => {
      const front = object.getData('front') as number | undefined
      return front ? 1e6 + front : (object as Phaser.GameObjects.Image).y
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
  }

  private buildHud() {
    const g = this.add.graphics()
    g.fillStyle(0x0c1410, 0.35).fillRect(0, BOTTOM - 156, WIDTH, HEIGHT - BOTTOM + 156)
    const top = SAFE.top + 8
    const menu = button(this, { id: 'menu', x: 6, y: top, w: 124, h: 48, onPress: () => goTo(this, 'menu') })
    const name = label(this, 10, 0, app.player?.name ?? '', { size: 14 })
    const coins = label(this, 10, 0, t('coins', { n: app.player?.coins ?? 0 }), { size: 14, color: 0x8a6400 })
    // Text height depends on the device zoom, so the two lines are centred from their measured size.
    name.setY(Math.round((48 - name.height - coins.height) / 2))
    coins.setY(name.y + name.height)
    menu.container.add([name, coins])
    if (app.player && !app.player.hasBackup && Object.keys(app.player.monsters).length >= 3) {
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
    localStorage.setItem(POSITION_KEY, JSON.stringify({ map, x, y, facing } satisfies Position))
    goTo(this, 'town', { banner: true })
  }

  private step(direction: Facing) {
    this.position.facing = direction
    const [dx, dy] = DELTA[direction]
    const x = this.position.x + dx
    const y = this.position.y + dy
    if (!this.walkable(x, y)) {
      this.hero.setFrame(`${direction}:0`)
      const blocked = this.barrierAt(x, y)
      if (blocked) {
        this.held = []
        void this.during(() => say(this, t(blocked.lockedKey)))
      }
      return
    }
    this.moving = true
    this.position.x = x
    this.position.y = y
    this.stride = 1 - this.stride
    this.hero.setFrame(`${direction}:${1 + this.stride}`)
    this.tweens.add({
      targets: this.hero,
      x: (x + 0.5) * CELL,
      y: (y + 1) * CELL - 2,
      duration: STEP_MS,
      onUpdate: () => {
        this.follow()
        this.sortActors()
      },
      onComplete: () => this.arrive(),
    })
  }

  private arrive() {
    this.moving = false
    localStorage.setItem(POSITION_KEY, JSON.stringify(this.position))
    if (!this.held.length) this.hero.setFrame(`${this.position.facing}:0`)

    const exit = this.exitAt(this.position.x, this.position.y)
    if (exit) {
      if (this.isExitOpen(exit) && exit.to) {
        this.travelTo(exit.to, exit.toX, exit.toY, exit.toFacing)
      } else {
        void this.during(() => say(this, t(exit.lockedKey)))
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

  private async pullLever(lever: 'a' | 'b') {
    const bit = lever === 'a' ? 1 : 2
    const next = this.worldProgress.harborTide ^ bit
    const on = (next & bit) !== 0
    this.worldProgress = updateWorld(app.player?.id, (progress) => {
      progress.harborTide = next
    })
    this.leverSprites.get(lever)?.setTexture(this.assets.key(`lever:${on ? 1 : 0}`))
    this.paintFloors()
    this.floor.setTexture(this.assets.key('ground'))
    sound.play(on ? 'confirm' : 'cancel')
    await say(this, t(lever === 'a' ? (on ? 'harborLeverAOn' : 'harborLeverAOff') : on ? 'harborLeverBOn' : 'harborLeverBOff'))
  }

  private async interactSign(sign: { key: TextKey; fastTravel?: boolean }) {
    if (!sign.fastTravel) {
      await say(this, t(sign.key))
      return
    }
    // Only implemented, already-visited, unlocked maps appear in fast travel (never arcade/mountain).
    const targets = FAST_TRAVEL_MAPS.filter(
      (id) => id !== this.map.id && this.worldProgress.visited.includes(id) && canEnterMap(MAPS[id]),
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

    const barrier = this.barrierAt(x, y)
    if (barrier) return this.during(() => say(this, t(barrier.lockedKey)))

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
    if (this.map.theme === 'harbor' && tile === 'C') {
      return this.during(() => say(this, t('gateArcadeConstruction')))
    }

    const npc = this.npcAt(x, y)
    if (!npc) return
    const sprite = this.people.get(npc)!
    const back: Record<Facing, Facing> = { up: 'down', down: 'up', left: 'right', right: 'left' }
    sprite.setFrame(`${back[this.position.facing]}:0`)
    sound.play('confirm')
    const talk = npc.talk
    if (talk.kind === 'say') return this.during(() => say(this, t(talk.key)))
    if (talk.kind === 'tower') return goTo(this, 'lobby')
    if (talk.kind === 'shop') return goTo(this, 'shop')
    if (talk.kind === 'heal') {
      return this.during(async () => {
        if (!(await confirm(this, t('healAsk')))) return
        await app.post('/api/heal')
        sound.play('heal')
        this.healSparkles()
        await say(this, t('healDone'))
      })
    }
    const beaten = Boolean(app.player?.trainersBeaten.includes(talk.id))
    const trainer = TRAINERS[talk.id]
    const promptText =
      trainer.kind === 'guardian' && (talk.id === 'marketGuardian' || talk.id === 'harborGuardian')
        ? t(talk.id === 'marketGuardian' ? (beaten ? 'marketGuardianPost' : 'marketGuardianPre') : beaten ? 'harborGuardianPost' : 'harborGuardianPre')
        : t(beaten ? 'trainerAgain' : 'trainerAsk', { name: trainerName(talk.id) })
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
