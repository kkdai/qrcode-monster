import Phaser from 'phaser'
import { QUEST_COUNT, dayOf, questStatuses, type BattleSource } from '@qrm/shared'
import { app } from '../app.ts'
import { BUILDINGS, MAP, MAP_HEIGHT, MAP_WIDTH, NPCS, SIGN, SOLID, SPAWN, type Npc } from '../art/map.ts'
import { personTexture, type Facing } from '../art/people.ts'
import { TILE, houseTexture, type HouseStyle } from '../art/tiles.ts'
import { canvasTexture } from '../art/pixel.ts'
import { sound } from '../audio.ts'
import { errorText, t, trainerName } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, HEIGHT, SAFE, WIDTH, type Pad } from '../ui/base.ts'
import { choose, confirm, say, toast } from '../ui/dialog.ts'
import { finishRestoredUi } from '../ui/restore.ts'
import { fadeIn, goTo, muteButton } from '../ui/screen.ts'
import { COLORS, button, drawPanel, label, panel } from '../ui/widgets.ts'
import { encounterTransition } from '../ui/fx.ts'
import { dpad } from '../ui/dpad.ts'

const SCALE = 2
const CELL = TILE * SCALE
const STEP_MS = 170
const ENCOUNTER_CHANCE = 0.12
const POSITION_KEY = 'qrm.position'
const DELTA: Record<Facing, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
const HELD_KEYS: Record<string, Facing> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' }

const HOUSES: Record<'tower' | 'heal' | 'shop', HouseStyle> = {
  tower: { roof: '#6a4aa8', roofLight: '#8a6ac8', wall: '#d8d0ec', emblem: 'tower' },
  heal: { roof: '#e0506a', roofLight: '#f47a8c', wall: '#fff0e0', emblem: 'cross' },
  shop: { roof: '#3f86c8', roofLight: '#68a8e0', wall: '#fff4d0', emblem: 'bag' },
}

interface Position {
  x: number
  y: number
  facing: Facing
}

function loadPosition(): Position {
  try {
    const saved = JSON.parse(localStorage.getItem(POSITION_KEY) ?? '') as Position
    if (walkable(saved.x, saved.y) && DELTA[saved.facing]) return saved
  } catch {
    // No usable saved position: start at the spawn point.
  }
  return { ...SPAWN, facing: 'down' }
}

const npcAt = (x: number, y: number) => NPCS.find((npc) => npc.x === x && npc.y === y)

function walkable(x: number, y: number) {
  const tile = MAP[y]?.[x]
  return tile !== undefined && !SOLID.has(tile) && !npcAt(x, y)
}

export class TownScene extends BaseScene {
  private position!: Position
  private hero!: Phaser.GameObjects.Sprite
  private world!: Phaser.GameObjects.Container
  private actors!: Phaser.GameObjects.Container
  private people = new Map<Npc, Phaser.GameObjects.Sprite>()
  private held: Facing[] = []
  private moving = false
  private busy = false
  private stride = 0

  constructor() {
    super('town')
  }

  create() {
    fadeIn(this)
    sound.music('town')
    this.held = []
    this.moving = false
    this.busy = false
    this.people.clear()
    this.position = loadPosition()
    this.buildWorld()
    this.buildHud()
    this.follow()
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
    })
    if (app.justRestored) {
      app.justRestored = false
      void this.during(() => finishRestoredUi(this))
    } else if (app.notice) {
      const notice = app.notice
      app.notice = null
      void this.during(() => say(this, t(notice)))
    }
  }

  update() {
    const direction = this.held.at(-1)
    if (direction && this.free()) this.step(direction)
  }

  /** Standing still with no popup or request in the way. */
  private free() {
    return !this.moving && !this.busy && this.activeTargets().some((target) => target.id === 'a')
  }

  private hold(direction: Facing | undefined, down: boolean) {
    if (!direction) return
    this.held = this.held.filter((other) => other !== direction)
    if (!down) return
    this.held.push(direction)
    // A quick tap can press and release within one frame, so step right away.
    if (this.free()) this.step(direction)
  }

  onKey(key: Pad | 'ok' | 'back') {
    // Outside a popup, arrows walk and OK talks. Inside one they move the focus as usual.
    if (!this.activeTargets().some((target) => target.id === 'a')) return super.onKey(key)
    if (key === 'ok') void this.interact()
    else if (key === 'back') goTo(this, 'party')
  }

  private buildWorld() {
    const ground = (name: string, water: 'water' | 'water2') =>
      canvasTexture(this, name, MAP_WIDTH * TILE, MAP_HEIGHT * TILE, (ctx) => {
        MAP.forEach((row, y) => {
          for (let x = 0; x < row.length; x++) {
            const tile = row[x]!
            const kind =
              tile === '=' ? 'path' : tile === ',' ? 'flower' : tile === '~' ? water : tile === '#' ? 'fence' : tile === 'S' ? 'sign' : tile === '"' ? 'tall' : (x * 7 + y * 3) % 5 ? 'grass' : 'grass2'
            const source = this.textures.get(`tile:${kind}`).getSourceImage() as HTMLCanvasElement
            ctx.drawImage(source, x * TILE, y * TILE)
            if (tile !== '~') continue
            // Banks along the edges of the pond.
            ctx.fillStyle = '#2f6fa8'
            if (MAP[y - 1]?.[x] !== '~') ctx.fillRect(x * TILE, y * TILE, TILE, 3)
            if (MAP[y]?.[x - 1] !== '~') ctx.fillRect(x * TILE, y * TILE, 2, TILE)
            if (MAP[y]?.[x + 1] !== '~') ctx.fillRect(x * TILE + TILE - 2, y * TILE, 2, TILE)
            if (MAP[y + 1]?.[x] !== '~') ctx.fillRect(x * TILE, y * TILE + TILE - 2, TILE, 2)
          }
        })
      })
    ground('ground', 'water')
    ground('ground2', 'water2')
    const floor = this.add.image(0, 0, 'ground').setOrigin(0).setScale(SCALE)
    this.time.addEvent({ delay: 700, loop: true, callback: () => floor.setTexture(floor.texture.key === 'ground' ? 'ground2' : 'ground') })
    this.actors = this.add.container(0, 0)
    this.world = this.add.container(0, 0, [floor, this.actors])

    MAP.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === 'T') this.actors.add(this.add.image(x * CELL + CELL, (y + 2) * CELL, 'tree').setOrigin(0.5, 0.93).setScale(SCALE))
        if (row[x] === '"') {
          // Drawn just below the hero's feet so walking through the grass hides the boots.
          const tuft = this.add.image((x + 0.5) * CELL, (y + 1) * CELL + 1, 'tuft').setOrigin(0.5, 1).setScale(SCALE, SCALE * 0.75)
          this.actors.add(tuft)
          this.tweens.add({ targets: tuft, angle: { from: -4, to: 4 }, yoyo: true, repeat: -1, duration: 900, delay: ((x + y) % 7) * 130, ease: 'Sine.inOut' })
        }
      }
    })
    for (const building of BUILDINGS) {
      const key = houseTexture(this, building.id, building.w, building.h, HOUSES[building.id])
      const bottom = (building.y + building.h) * CELL
      this.actors.add(this.add.image(building.x * CELL, bottom + 3 * SCALE, key).setOrigin(0, 1).setScale(SCALE))
      const name = t(building.id === 'heal' ? 'heal' : building.id)
      const x = (building.x + building.w / 2) * CELL
      const plate = this.add.rectangle(x, building.y * CELL + 6, name.length * 14 + 28, 22, COLORS.ink, 0.85).setStrokeStyle(2, 0xfff0c8)
      const text = label(this, x, building.y * CELL + 6, name, { size: 12, color: 0xfff0c8, align: 'center' }).setOrigin(0.5)
      plate.setData('front', 1)
      text.setData('front', 2)
      this.actors.add([plate, text])
    }
    for (const npc of NPCS) {
      const sprite = this.add.sprite((npc.x + 0.5) * CELL, (npc.y + 1) * CELL - 2, personTexture(this, npc.look), `${npc.facing}:0`).setOrigin(0.5, 1).setScale(SCALE)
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
    const x = Phaser.Math.Clamp(this.hero.x - WIDTH / 2, 0, MAP_WIDTH * CELL - WIDTH)
    // The hero sits above the middle so the controls do not cover the way ahead.
    const y = Phaser.Math.Clamp(this.hero.y - HEIGHT * 0.45, 0, MAP_HEIGHT * CELL - HEIGHT)
    this.world.setPosition(-Math.round(x), -Math.round(y))
  }

  private buildHud() {
    // The strip the camera is allowed to scroll past the map, behind the controls.
    const g = this.add.graphics()
    g.fillStyle(0x0c1410, 0.35).fillRect(0, BOTTOM - 156, WIDTH, HEIGHT - BOTTOM + 156)
    const top = SAFE.top + 8
    const menu = button(this, { id: 'menu', x: 6, y: top, w: 124, h: 48, onPress: () => goTo(this, 'menu') })
    menu.container.add([
      label(this, 10, 6, app.player?.name ?? '', { size: 14 }),
      label(this, 10, 26, t('coins', { n: app.player?.coins ?? 0 }), { size: 12, color: 0x8a6400 }),
    ])
    if (app.player && !app.player.hasBackup && Object.keys(app.player.monsters).length >= 3) {
      const dot = this.add.graphics()
      dot.fillStyle(COLORS.ink).fillCircle(116, 10, 6)
      dot.fillStyle(COLORS.accent).fillCircle(116, 10, 4)
      menu.container.add(dot)
    }
    button(this, { id: 'party', x: 138, y: top, w: 80, h: 48, size: 14, text: t('party'), onPress: () => goTo(this, 'party') })
    button(this, { id: 'dex', x: 222, y: top, w: 76, h: 48, size: 14, text: t('dex'), onPress: () => goTo(this, 'dex') })
    muteButton(this, 304, top)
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

  private step(direction: Facing) {
    this.position.facing = direction
    const [dx, dy] = DELTA[direction]
    const x = this.position.x + dx
    const y = this.position.y + dy
    if (!walkable(x, y)) {
      this.hero.setFrame(`${direction}:0`)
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
    if (MAP[this.position.y]![this.position.x] !== '"') return
    sound.play('step')
    if (Math.random() < ENCOUNTER_CHANCE) void this.battle({ type: 'grass' })
  }

  /** Stops walking while a conversation or request is in progress. */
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

  private async interact() {
    if (this.busy || this.moving) return
    const [dx, dy] = DELTA[this.position.facing]
    const x = this.position.x + dx
    const y = this.position.y + dy
    if (x === SIGN.x && y === SIGN.y) return this.during(() => say(this, t('signTown')))
    const npc = npcAt(x, y)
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
    const beaten = app.player?.trainersBeaten.includes(talk.id)
    const accepted = await choose(this, t(beaten ? 'trainerAgain' : 'trainerAsk', { name: trainerName(talk.id) }), [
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
