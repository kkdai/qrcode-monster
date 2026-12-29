/** Battle feel & audio E2E: damped shake, sprite/camera restore, steady UI, reduced-motion, mute & song switching. */
import assert from 'node:assert/strict'
import { speciesOf } from '../../shared/src/index.ts'
import { genomeOf } from '../../client/src/about/genome.ts'
import { adventurer, fight, scanText } from '../actions.ts'
import type { Game } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

interface AudioDebug {
  song: string | null
  muted: boolean
  contextState: string
  activeSessions: number
  fadingSessions: number
}

interface ActorPoseDebug {
  x: number
  y: number
  homeX: number
  homeY: number
  scaleX: number
  scaleY: number
  homeScale: number
  cardX: number
  cardY: number
  visible: boolean
  hp: number
  maxHp: number
}

interface BattleDebug {
  cameraX: number
  cameraY: number
  stageX: number
  stageY: number
  foe: ActorPoseDebug
  you: ActorPoseDebug
  lastImpact: {
    tier: string
    shakePx: number
    hitStopMs: number
    vibrateMs: number
    reducedMotion: boolean
  } | null
}

declare const window: {
  qrm: {
    audio(): AudioDebug
    battle(): BattleDebug | null
  }
  __feelProbe?: {
    stop(): void
    result(): {
      samples: number
      maxStageOffset: number
      maxCameraOffset: number
      maxCardOffset: number
      seenImpacts: NonNullable<BattleDebug['lastImpact']>[]
    }
  }
}

async function findQrWithElement(element: 'fire' | 'water' | 'wood' | 'electric', skip = 0): Promise<string> {
  let found = 0
  for (let i = 0; i < 500; i++) {
    const text = `battle-feel-qr-${element}-${i}`
    const genome = await genomeOf(text)
    if (speciesOf(genome).element === element) {
      if (found === skip) return text
      found++
    }
  }
  throw new Error(`Could not find QR with element ${element}`)
}

async function startProbe(game: Game) {
  await game.page.evaluate(() => {
    let running = true
    let samples = 0
    let maxStageOffset = 0
    let maxCameraOffset = 0
    let maxCardOffset = 0
    const seenImpacts: NonNullable<BattleDebug['lastImpact']>[] = []
    let lastImpactRef: BattleDebug['lastImpact'] = null

    const tick = () => {
      if (!running) return
      const b = window.qrm?.battle()
      if (b) {
        samples++
        const stageOff = Math.hypot(b.stageX, b.stageY)
        const camOff = Math.hypot(b.cameraX, b.cameraY)
        const cardOff = Math.max(Math.hypot(b.foe.cardX, b.foe.cardY), Math.hypot(b.you.cardX, b.you.cardY))
        if (stageOff > maxStageOffset) maxStageOffset = stageOff
        if (camOff > maxCameraOffset) maxCameraOffset = camOff
        if (cardOff > maxCardOffset) maxCardOffset = cardOff
        if (b.lastImpact && b.lastImpact !== lastImpactRef) {
          lastImpactRef = b.lastImpact
          seenImpacts.push(b.lastImpact)
        }
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)

    window.__feelProbe = {
      stop: () => {
        running = false
      },
      result: () => ({ samples, maxStageOffset, maxCameraOffset, maxCardOffset, seenImpacts }),
    }
  })
}

async function stopProbe(game: Game) {
  return game.page.evaluate(() => {
    window.__feelProbe?.stop()
    return window.__feelProbe!.result()
  })
}

async function getAudio(game: Game) {
  return game.page.evaluate(() => window.qrm.audio())
}

async function getBattle(game: Game) {
  return game.page.evaluate(() => window.qrm.battle())
}

function assertSettled(battle: BattleDebug, label: string) {
  assert.equal(battle.cameraX, 0, `${label}: main camera X at 0`)
  assert.equal(battle.cameraY, 0, `${label}: main camera Y at 0`)
  assert.equal(battle.stageX, 0, `${label}: stage X restored to 0`)
  assert.equal(battle.stageY, 0, `${label}: stage Y restored to 0`)
  for (const [side, pose] of [
    ['foe', battle.foe],
    ['you', battle.you],
  ] as const) {
    assert.equal(pose.cardX, 0, `${label}: ${side} card X restored`)
    assert.equal(pose.cardY, 0, `${label}: ${side} card Y restored`)
    if (pose.visible) {
      assert.ok(Math.abs(pose.x - pose.homeX) < 0.05, `${label}: ${side} sprite X restored (${pose.x} vs ${pose.homeX})`)
      assert.ok(Math.abs(pose.y - pose.homeY) < 0.05, `${label}: ${side} sprite Y restored (${pose.y} vs ${pose.homeY})`)
    }
  }
}

await scenario(async (ctx) => {
  const { open, step } = ctx

  // 1. Verify title screen music and mute button persistence.
  const titleCheck = await open(VIEWS.mobile)
  await titleCheck.game.waitScene('title')
  await titleCheck.game.waitFor('mute')
  assert.equal((await getAudio(titleCheck.game)).song, 'town', 'title plays town music')
  assert.equal((await getAudio(titleCheck.game)).muted, false, 'starts unmuted')
  await titleCheck.game.tap('mute')
  assert.equal((await getAudio(titleCheck.game)).muted, true, 'mute button mutes audio')
  await titleCheck.game.tap('mute')
  assert.equal((await getAudio(titleCheck.game)).muted, false, 'mute button unmutes audio')
  assert.deepEqual(titleCheck.errors, [], 'no console errors on title')
  await titleCheck.context.close()
  step('verified title music and mute toggle')

  // 2. Create a water starter adventurer at Lv.12 so move-0 is neutral (normal) and move-1 is water (super vs fire).
  const adv = await adventurer(ctx)
  const { game, page, errors } = adv
  await adv.setParty(12)
  await adv.restart()
  await game.advance('scan')

  const townAudio = await getAudio(game)
  assert.equal(townAudio.song, 'town', 'town scene plays town music')
  assert.equal(townAudio.activeSessions, 1, 'exactly one active music session in town')

  const fireQr1 = await findQrWithElement('fire', 0)
  const fireQr2 = await findQrWithElement('fire', 1)

  // 3. Enter wild battle vs Fire monster and verify music switches cleanly to battle.
  await scanText(game, fireQr1)
  await game.waitFor('fight')
  const battleAudio = await getAudio(game)
  assert.equal(battleAudio.song, 'battle', 'battle scene plays battle music')
  assert.equal(battleAudio.activeSessions, 1, 'exactly one active music session in battle')

  const initialTargets = await game.targets()
  const initialMenu = Object.fromEntries(
    initialTargets.filter((t) => ['fight', 'swap', 'bag', 'run'].includes(t.id)).map((t) => [t.id, { x: t.x, y: t.y, w: t.w, h: t.h }]),
  )
  const initialBattle = (await getBattle(game))!
  assertSettled(initialBattle, 'before first attack')
  step('entered battle with settled sprites, stage, and battle music')

  // 4. Normal attack (move-0: neutral Tackle): capture mid-shake screenshots and verify restore + steady menu.
  await game.tap('fight')
  await game.waitFor('move-0')
  await startProbe(game)
  await game.tap('move-0')

  await game.until(
    'normal attack shake started',
    async () => {
      const b = await getBattle(game)
      return b && Math.hypot(b.stageX, b.stageY) > 0.5
    },
    10_000,
  )
  await game.shot('battle-feel-01-normal-shake-a')
  await page.waitForTimeout(55)
  await game.shot('battle-feel-02-normal-shake-b')

  await game.until('turn settled after normal attack', async () => {
    const ids = await game.ids()
    return ids.includes('fight') || ids.includes('next')
  })
  const normalProbe = await stopProbe(game)
  assert.ok(normalProbe.maxStageOffset >= 2, `normal attack shook stage (max=${normalProbe.maxStageOffset.toFixed(2)}px)`)
  assert.equal(normalProbe.maxCameraOffset, 0, 'main UI camera stayed steady during normal shake')

  if ((await game.ids()).includes('fight')) {
    const afterNormal = (await getBattle(game))!
    assertSettled(afterNormal, 'after normal attack')
    const afterTargets = await game.targets()
    assert.ok(Object.keys(initialMenu).length >= 3, 'recorded at least fight, bag, run menu buttons')
    for (const id of Object.keys(initialMenu)) {
      const t = afterTargets.find((item) => item.id === id)
      assert.deepEqual(t ? { x: t.x, y: t.y, w: t.w, h: t.h } : null, initialMenu[id], `menu button ${id} did not drift`)
    }
    step(`normal attack shook stage (${normalProbe.maxStageOffset.toFixed(1)}px) and restored cleanly`)

    // 5. Strong attack (move-1: super-effective Water move vs Fire): capture consecutive shake screenshots.
    await game.tap('fight')
    await game.waitFor('move-1')
    await startProbe(game)
    await game.tap('move-1')

    await game.until(
      'heavy attack shake started',
      async () => {
        const b = await getBattle(game)
        return b && Math.hypot(b.stageX, b.stageY) > 2
      },
      10_000,
    )
    await game.shot('battle-feel-03-heavy-shake-a')
    await page.waitForTimeout(60)
    await game.shot('battle-feel-04-heavy-shake-b')
    await page.waitForTimeout(60)
    await game.shot('battle-feel-05-heavy-shake-c')

    await game.until('turn settled after heavy attack', async () => {
      const ids = await game.ids()
      return ids.includes('fight') || ids.includes('next') || !(await game.scene()).includes('battle')
    })
    const heavyProbe = await stopProbe(game)
    assert.ok(heavyProbe.maxStageOffset >= 5, `heavy/finish attack shook stage strongly (max=${heavyProbe.maxStageOffset.toFixed(2)}px)`)
    assert.equal(heavyProbe.maxCameraOffset, 0, 'main UI camera stayed steady during heavy shake')
    assert.ok(
      heavyProbe.seenImpacts.some((imp) => (imp.tier === 'heavy' || imp.tier === 'finish') && imp.hitStopMs >= 60),
      `recorded heavy/finish impact with hit-stop: ${JSON.stringify(heavyProbe.seenImpacts)}`,
    )
    if ((await game.ids()).includes('fight')) {
      assertSettled((await getBattle(game))!, 'after heavy attack')
    }
    step(`heavy/finish attack shook stage (${heavyProbe.maxStageOffset.toFixed(1)}px) and restored cleanly`)
  }

  // Exit battle back to town and verify town music resumes cleanly.
  if ((await game.scene()).includes('battle')) {
    await fight(game, 'run')
  } else {
    await game.waitScene('town')
    await game.advance('scan')
  }
  const backTownAudio = await getAudio(game)
  assert.equal(backTownAudio.song, 'town', 'returning to town switches music back to town')
  assert.equal(backTownAudio.activeSessions, 1, 'exactly one active music session after returning to town')
  step('verified battle -> town music transition')

  // 6. Reduced motion: emulate prefers-reduced-motion: reduce and confirm zero stage/camera movement.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await scanText(game, fireQr2)
  await game.waitFor('fight')
  await game.tap('fight')
  await game.waitFor('move-1')
  await startProbe(game)
  await game.tap('move-1')

  await game.until('reduced-motion turn settled', async () => {
    const ids = await game.ids()
    return ids.includes('fight') || ids.includes('next') || !(await game.scene()).includes('battle')
  })
  const reducedProbe = await stopProbe(game)
  assert.equal(reducedProbe.maxStageOffset, 0, 'stage never moved under prefers-reduced-motion: reduce')
  assert.equal(reducedProbe.maxCameraOffset, 0, 'camera never moved under prefers-reduced-motion: reduce')
  assert.equal(reducedProbe.maxCardOffset, 0, 'HP card never moved under prefers-reduced-motion: reduce')
  assert.ok(
    reducedProbe.seenImpacts.length > 0 && reducedProbe.seenImpacts.every((imp) => imp.reducedMotion && imp.hitStopMs === 0 && imp.shakePx === 0),
    `reduced-motion impacts disabled shake and hit-stop: ${JSON.stringify(reducedProbe.seenImpacts)}`,
  )
  step('verified prefers-reduced-motion: reduce keeps stage, camera, and cards motionless')

  // 7. Capture success: foe sprite must stay hidden when the result dialog appears (not restored by resetPose).
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  if ((await game.ids()).includes('catch')) {
    await game.tap('catch')
  } else {
    await game.tap('bag')
    await game.waitFor('capsule')
    await game.tap('capsule')
  }
  // First catch is guaranteed; wait for the result dialog ("next") while still in BattleScene.
  await game.waitFor('next')
  const afterCapture = (await getBattle(game))!
  assert.equal(afterCapture.foe.visible, false, 'captured foe sprite must stay hidden on result screen')
  step('verified captured foe stays hidden when result screen appears')

  if ((await game.scene()).includes('battle')) {
    await fight(game, 'run')
  }
  assert.deepEqual(errors, [], 'no browser console errors')
})
