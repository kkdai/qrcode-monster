/** Weakness feedback E2E: default hybrid d, modes a/b/c/off, 3rd-hit compression, reduced-motion, and 3-lang x 2-size non-overlap screenshots. */
import assert from 'node:assert/strict'
import { speciesOf, statsOf } from '../../shared/src/index.ts'
import { genomeOf } from '../../client/src/about/genome.ts'
import { adventurer, fight, scanText } from '../actions.ts'
import type { Game, Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

interface Box {
  x: number
  y: number
  w: number
  h: number
  text?: string
}

interface BattleDebug {
  cameraX: number
  cameraY: number
  stageX: number
  stageY: number
  stageScaleX: number
  stageScaleY: number
  dimAlpha: number
  weakStyle: string
  weakHitsInBattle: number
  callout: Box | null
  lastCallout: Box | null
  lastNumber: Box | null
  hudBoxes: { message: Box; foeCard: Box; youCard: Box }
  foe: { x: number; y: number; homeX: number; homeY: number; cardX: number; cardY: number; visible: boolean }
  you: { x: number; y: number; homeX: number; homeY: number; cardX: number; cardY: number; visible: boolean }
  lastImpact: {
    tier: string
    weak: boolean
    crit: boolean
    weakStyle: string
    weakHitIndex: number
    zoom: number
    shakePx: number
    hitStopMs: number
    reducedMotion: boolean
  } | null
}

declare const window: {
  qrm: { battle(): BattleDebug | null }
  __weakProbe?: {
    stop(): void
    result(): {
      maxStageOffset: number
      maxStageScale: number
      maxDimAlpha: number
      seenCallout: Box | null
      seenImpacts: NonNullable<BattleDebug['lastImpact']>[]
    }
  }
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

function assertCalloutClear(callout: Box, battle: BattleDebug, context: string) {
  assert.ok(callout.x >= 0 && callout.x + callout.w <= 360, `${context}: callout within 360px width (${JSON.stringify(callout)})`)
  assert.ok(!overlaps(callout, battle.hudBoxes.message), `${context}: callout overlaps message box`)
  assert.ok(!overlaps(callout, battle.hudBoxes.foeCard), `${context}: callout overlaps foe HP card`)
  assert.ok(!overlaps(callout, battle.hudBoxes.youCard), `${context}: callout overlaps you HP card`)
  if (battle.lastNumber) {
    assert.ok(!overlaps(callout, battle.lastNumber), `${context}: callout (${JSON.stringify(callout)}) overlaps damage number (${JSON.stringify(battle.lastNumber)})`)
  }
}

function assertRestored(battle: BattleDebug, context: string) {
  assert.equal(battle.cameraX, 0, `${context}: cameraX at 0`)
  assert.equal(battle.cameraY, 0, `${context}: cameraY at 0`)
  assert.equal(battle.stageX, 0, `${context}: stageX at 0`)
  assert.equal(battle.stageY, 0, `${context}: stageY at 0`)
  assert.equal(battle.stageScaleX, 1, `${context}: stageScaleX at 1`)
  assert.equal(battle.stageScaleY, 1, `${context}: stageScaleY at 1`)
  assert.equal(battle.dimAlpha, 0, `${context}: dimAlpha at 0`)
}

async function findQrWithElement(element: 'fire' | 'water' | 'wood' | 'electric', skip = 0): Promise<string> {
  let found = 0
  for (let i = 0; i < 600; i++) {
    const text = `weakness-e2e-${element}-${i}`
    const genome = await genomeOf(text)
    if (speciesOf(genome).element === element) {
      if (found === skip) return text
      found++
    }
  }
  throw new Error(`No QR found for element ${element}`)
}

async function startWeakProbe(game: Game) {
  await game.page.evaluate(() => {
    let running = true
    let maxStageOffset = 0
    let maxStageScale = 1
    let maxDimAlpha = 0
    let seenCallout: Box | null = null
    const seenImpacts: NonNullable<BattleDebug['lastImpact']>[] = []
    let lastRef: BattleDebug['lastImpact'] = window.qrm?.battle()?.lastImpact ?? null
    const tick = () => {
      if (!running) return
      const b = window.qrm?.battle()
      if (b) {
        const off = Math.hypot(b.stageX, b.stageY)
        if (off > maxStageOffset) maxStageOffset = off
        if (b.stageScaleX > maxStageScale) maxStageScale = b.stageScaleX
        if (b.dimAlpha > maxDimAlpha) maxDimAlpha = b.dimAlpha
        if (b.callout) seenCallout = b.callout
        if (b.lastImpact && b.lastImpact !== lastRef) {
          lastRef = b.lastImpact
          seenImpacts.push(b.lastImpact)
        }
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    window.__weakProbe = {
      stop: () => {
        running = false
      },
      result: () => ({ maxStageOffset, maxStageScale, maxDimAlpha, seenCallout, seenImpacts }),
    }
  })
}

async function stopWeakProbe(game: Game) {
  return game.page.evaluate(() => {
    window.__weakProbe?.stop()
    return window.__weakProbe!.result()
  })
}

async function getBattle(game: Game) {
  return game.page.evaluate(() => window.qrm.battle())
}

await scenario(async (ctx) => {
  const { url, open, step } = ctx
  const adv = await adventurer(ctx)
  const { game, page, errors } = adv

  // Give our water starter Lv.14 and a second caught monster so fights stay steady and first-catch prompts don't interfere.
  await adv.edit((stored) => {
    const lead = stored.monsters[stored.party[0]]
    lead.level = 14
    lead.hp = statsOf(lead.genome, 14).hp
    stored.monsters.extra = { ...lead, id: 'extra', level: 10, hp: statsOf(lead.genome, 10).hp }
  })
  await adv.restart()
  await game.advance('scan')

  const fireQrs = await Promise.all(Array.from({ length: 14 }, (_, i) => findQrWithElement('fire', i)))

  // 1. Default hybrid `d`: zoom (~1.06x), dim, callout, non-overlap, clean restore, AND 3rd-hit half compression!
  await scanText(game, fireQrs[0]!)
  await game.waitFor('fight')
  assert.equal((await getBattle(game))!.weakStyle, 'd', 'default weakStyle is hybrid d')

  const hitStops: number[] = []
  for (let hit = 1; hit <= 3; hit++) {
    // Recharge energy with move-0 if move-1 isn't affordable yet.
    await game.tap('fight')
    await game.waitFor('move-0')
    if (!(await game.ids()).includes('move-1')) {
      await game.tap('move-0')
      await game.until('turn settled after recharge', async () => {
        const ids = await game.ids()
        return ids.includes('fight') || ids.includes('next') || !(await game.scene()).includes('battle')
      })
      if (!(await game.ids()).includes('fight')) break
      await game.tap('fight')
      await game.waitFor('move-1')
    }
    await startWeakProbe(game)
    await game.tap('move-1')
    await game.until('weak turn settled', async () => {
      const ids = await game.ids()
      return ids.includes('fight') || ids.includes('next') || !(await game.scene()).includes('battle')
    })
    const probe = await stopWeakProbe(game)
    const weakImp = probe.seenImpacts.find((imp) => imp.weak)
    assert.ok(weakImp, `hit ${hit}: recorded weak impact`)
    hitStops.push(weakImp!.hitStopMs)
    if (hit === 1) {
      assert.ok(probe.maxStageScale > 1.01, `d mode zoomed battlefield (maxScale=${probe.maxStageScale.toFixed(3)})`)
      assert.ok(probe.maxDimAlpha > 0.1, `d mode dimmed arena (maxDim=${probe.maxDimAlpha.toFixed(2)})`)
      assert.ok(probe.seenCallout, 'd mode showed weakness callout')
      const settled = (await getBattle(game))!
      assertCalloutClear(probe.seenCallout!, settled, 'd-hit-1')
    }
    if ((await game.ids()).includes('fight')) {
      assertRestored((await getBattle(game))!, `after weak hit ${hit}`)
    } else {
      break
    }
  }
  if (hitStops.length >= 3) {
    assert.ok(hitStops[2]! <= Math.ceil(hitStops[0]! * 0.55), `3rd weakness hit compressed hitStop (${hitStops[2]} vs ${hitStops[0]})`)
    step(`verified hybrid d zoom/dim/callout/restore and 3rd-hit compression (${hitStops.join(' -> ')}ms)`)
  } else {
    step(`verified hybrid d zoom/dim/callout/restore (KO in ${hitStops.length} hits)`)
  }

  if ((await game.scene()).includes('battle')) await fight(game, 'run')
  else {
    await game.waitScene('town')
    await game.advance('scan')
  }

  // 2. Verify ?weak=a, b, c, off overrides under ?e2e.
  const token = await page.evaluate(() => localStorage.getItem('qrm.token'))
  for (const [idx, mode] of (['b', 'a', 'c', 'off'] as const).entries()) {
    await page.goto(`${url}/?e2e&weak=${mode}`)
    await game.tap('start')
    await game.waitScene('town')
    await game.advance('scan')
    await scanText(game, fireQrs[idx + 1]!)
    await game.waitFor('fight')
    assert.equal((await getBattle(game))!.weakStyle, mode, `URL override selected weak=${mode}`)
    await game.tap('fight')
    await game.waitFor('move-1')
    await startWeakProbe(game)
    await game.tap('move-1')
    await game.until(`mode ${mode} turn settled`, async () => {
      const ids = await game.ids()
      return ids.includes('fight') || ids.includes('next') || !(await game.scene()).includes('battle')
    })
    const probe = await stopWeakProbe(game)
    if (mode === 'b') {
      assert.ok(probe.maxStageScale > 1.05, `mode b zoomed noticeably (${probe.maxStageScale.toFixed(3)})`)
      assert.ok(probe.seenCallout, 'mode b showed callout')
    } else {
      assert.equal(probe.maxStageScale, 1, `mode ${mode} did not zoom`)
    }
    if ((await game.ids()).includes('fight')) {
      assertRestored((await getBattle(game))!, `mode ${mode} settled`)
      await fight(game, 'run')
    } else {
      await game.waitScene('town')
      await game.advance('scan')
    }
  }
  step('verified ?weak=a|b|c|off overrides and exact restoration')

  // 3. Reduced motion in default d: NO shake, NO zoom, KEEP callout!
  await page.goto(`${url}/?e2e`)
  await game.tap('start')
  await game.waitScene('town')
  await game.advance('scan')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await scanText(game, fireQrs[5]!)
  await game.waitFor('fight')
  await game.tap('fight')
  await game.waitFor('move-1')
  await startWeakProbe(game)
  await game.tap('move-1')
  await game.until('reduced-motion weak turn settled', async () => {
    const ids = await game.ids()
    return ids.includes('fight') || ids.includes('next') || !(await game.scene()).includes('battle')
  })
  const reducedProbe = await stopWeakProbe(game)
  assert.equal(reducedProbe.maxStageOffset, 0, 'reduced-motion: no shake')
  assert.equal(reducedProbe.maxStageScale, 1, 'reduced-motion: no zoom')
  assert.ok(reducedProbe.seenCallout, 'reduced-motion: preserved weakness callout text')
  assert.ok(
    reducedProbe.seenImpacts.some((imp) => imp.weak && imp.reducedMotion && imp.hitStopMs === 0),
    'reduced-motion: hit-stop disabled',
  )
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  if ((await game.scene()).includes('battle')) await fight(game, 'run')
  step('verified reduced-motion preserves callout/effects with zero shake or zoom')

  // 4. Trilingual x 2 viewports (360x640 and 390x844) non-overlap screenshots.
  await adv.setParty(14)
  let qrIdx = 6
  const worldState = await page.evaluate(() => localStorage.getItem('qrm.world'))
  for (const view of [SMALL_VIEW, VIEWS.mobile]) {
    const phone = await open(view)
    for (const lang of ['zh-TW', 'en', 'ja'] as const) {
      await adv.setParty(14)
      await phone.page.evaluate(
        ([tok, l, w]) => {
          localStorage.setItem('qrm.token', tok!)
          localStorage.setItem('qrm.lang', l!)
          if (w) localStorage.setItem('qrm.world', w)
        },
        [token, lang, worldState],
      )
      await phone.page.goto(`${url}/?e2e&lang=${lang}`)
      await phone.game.tap('start')
      await phone.game.waitScene('town')
      await phone.game.advance('scan')
      await scanText(phone.game, fireQrs[qrIdx++]!)
      await phone.game.waitFor('fight')
      await phone.game.tap('fight')
      await phone.game.waitFor('move-1')
      await startWeakProbe(phone.game)
      await phone.game.tap('move-1')
      await phone.game.until(
        `callout visible (${view.name}-${lang})`,
        async () => Boolean((await getBattle(phone.game))?.callout),
        10_000,
      )
      await phone.game.shot(`weak-d-${view.width}x${view.height}-${lang}`)
      await phone.game.until('shot turn settled', async () => {
        const ids = await phone.game.ids()
        return ids.includes('fight') || ids.includes('next') || !(await phone.game.scene()).includes('battle')
      })
      const probe = await stopWeakProbe(phone.game)
      assert.ok(probe.seenCallout, `${view.name}-${lang}: callout captured`)
      const settled = (await getBattle(phone.game))!
      assertCalloutClear(probe.seenCallout!, settled, `${view.name}-${lang}`)
      if ((await phone.game.scene()).includes('battle')) await fight(phone.game, 'run')
    }
    assert.deepEqual(phone.errors, [], `${view.name} console errors`)
    await phone.context.close()
  }
  step('captured and verified 3 languages x 2 viewports weakness callout screenshots with zero overlap')

  assert.deepEqual(errors, [], 'no browser console errors')
})
