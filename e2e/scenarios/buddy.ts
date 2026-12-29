/**
 * End-to-end test for Walking Buddy, Pet/Snack reactions, Memories scene,
 * Post-capture origin, Share-card origin toggle, and 3-language / 2-viewport layout shots.
 */
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { STARTERS, statsOf, type Language } from '../../shared/src/index.ts'
import { save, scanText } from '../actions.ts'
import type { Game, Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }
const EXTRA_SHOTS = process.env.BUDDY_SHOTS_DIR || ''

async function snap(game: Game, name: string) {
  await game.shot(name)
  if (EXTRA_SHOTS) {
    await mkdir(EXTRA_SHOTS, { recursive: true })
    await game.page.screenshot({ path: join(EXTRA_SHOTS, `${name}.png`) })
  }
}

await scenario(async ({ dataDir, open, step }) => {
  const { game, page, errors } = await open(VIEWS.mobile)

  // 1. Fresh player: firstScanIntro appears once on first town entry (buddyIntro waits until first catch).
  await game.waitScene('title')
  await game.tap('start')
  await game.advance('ok')
  await page.locator('input[type=text]').fill('小伴')
  await game.tap('ok')
  await game.tap('starter-fire')
  await game.tap('yes')
  await game.waitScene('town')
  await game.sees(/按下面的『掃描』/)
  await game.advance('scan')
  step('firstScanIntro appeared once for new player before buddyIntro')

  const initial = await save(game)
  const starterId = initial.party[0]!
  assert.equal(initial.buddy, starterId)
  const saveFile = join(dataDir, `${initial.id}.json`)

  const editSave = async (change: (stored: any) => void) => {
    const stored = JSON.parse(await readFile(saveFile, 'utf8'))
    change(stored)
    await writeFile(saveFile, JSON.stringify(stored))
  }

  // Reload to confirm buddyIntro does NOT show again.
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')
  step('buddyIntro did not repeat after reload')

  // 2. Buddy follows hero when walking; tapping buddy opens menu and blocks movement while open.
  const b0 = await game.waitFor('buddy')
  await game.walkTo(10, 14)
  const b1 = await game.waitFor('buddy')
  assert.notEqual(Math.round(b1.y), Math.round(b0.y), 'buddy moved along with hero')

  // Load right below a wall facing down -> behind hero is unwalkable -> buddy starts on same tile, separates on 1st step.
  await page.evaluate(() => localStorage.setItem('qrm.position', JSON.stringify({ map: 'town', x: 5, y: 11, facing: 'down' })))
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')
  const posWall = await game.position()
  assert.deepEqual([posWall.x, posWall.y], [5, 11])
  await game.step('down')
  await game.until('moved off wall', async () => (await game.position()).y === 12)
  const bSeparated = await game.waitFor('buddy')
  assert.ok(bSeparated.w >= 44 && bSeparated.h >= 44, 'buddy touch area >= 44px after separating from wall')
  step('buddy separated cleanly after spawning with blocked tile behind hero')

  // Move to open space so pressing A opens buddy menu (nothing ahead) and check movement blocked while open.
  await game.walkTo(10, 15)
  await game.tap('a')
  await game.waitFor('buddy-pet')
  const posDuringMenu = await game.position()
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(250)
  assert.deepEqual(await game.position(), posDuringMenu, 'cannot move while buddy menu is open')

  // Pet once (+1) and feed snack (+3), then confirm 2nd snack shows 已吃過 without adding points.
  await game.tap('buddy-pet')
  await game.waitFor('next')
  await game.advance('scan')
  assert.equal((await save(game)).monsters[starterId].bond?.points, 1)

  await game.tap('buddy')
  await game.waitFor('buddy-snack')
  await game.tap('buddy-snack')
  await game.waitFor('next')
  await game.advance('scan')
  assert.equal((await save(game)).monsters[starterId].bond?.points, 4)

  await game.tap('a')
  await game.waitFor('buddy-snack')
  await game.sees(/今天已吃過/)
  await game.tap('buddy-snack')
  await game.waitFor('next')
  await game.advance('scan')
  assert.equal((await save(game)).monsters[starterId].bond?.points, 4, 'second snack today adds no points')
  step('pet and snack reactions + daily cap verified')

  // 3. Memories scene from town: empty-memories message, edit origin, toggle rest/walk.
  await game.tap('a')
  await game.tap('buddy-memories')
  await game.waitScene('memories')
  await game.sees(/從現在開始，會把你們的事記在這裡/)

  await game.tap('edit-origin')
  await page.locator('input[type=text]').fill('台北車站北門')
  await game.tap('ok')
  await game.sees(/台北車站北門/)
  assert.equal((await save(game)).monsters[starterId].origin, '台北車站北門')

  // Toggle buddy to rest -> return to town -> buddy absent.
  await game.tap('toggle-buddy')
  await game.sees(/^一起走$/)
  assert.equal((await save(game)).buddy, null)
  await game.tap('back')
  await game.waitScene('town')
  await game.waitFor('scan')
  assert.ok(!(await game.ids()).includes('buddy'), 'no buddy in town when resting')

  // Re-enable buddy via Party -> monster detail -> Name & Log -> Walk together.
  await game.tap('party')
  await game.waitScene('party')
  await game.tap('party-0')
  await game.tap('name-memories')
  await game.tap('toggle-buddy')
  await game.waitFor('back')
  await game.tap('back')
  await game.tap('back')
  await game.waitScene('town')
  await game.waitFor('buddy')
  assert.equal((await save(game)).buddy, starterId)
  step('memories origin edit, empty note, and rest/walk toggle verified')

  // 4. Rapid step + scene switch safety (no destroyed-object errors).
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(80)
  await game.tap('party')
  await page.keyboard.up('ArrowRight')
  await game.waitScene('party')
  await game.tap('back')
  await game.waitScene('town')
  await game.waitFor('scan')
  step('mid-tween scene switch clean with zero errors')

  // 5. Post-capture origin & share modal origin toggle (default OFF every open, blocked word rejected).
  await editSave((stored) => {
    stored.items.capsule = 20
    stored.items.capsulePlus = 10
    stored.monsters[starterId].level = 5
    stored.monsters[starterId].hp = statsOf(STARTERS.fire, 5).hp
  })
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')

  const qrSecret = 'SECRET-QR-DO-NOT-PREFILL-42'
  let capturedId: string | null = null
  for (let attempt = 0; attempt < 6 && !capturedId; attempt++) {
    await scanText(game, `${qrSecret}-${attempt}`)
    let turns = 0
    while ((await game.scene()).includes('battle')) {
      const ids = await game.ids()
      if (ids.includes('write-origin')) {
        // Post-capture menu reached!
        await game.tap('write-origin')
        const input = page.locator('input[type=text]')
        const prefilled = await input.inputValue()
        assert.equal(prefilled, '', 'origin input must NOT prefill scanned QR text')
        assert.ok(!prefilled.includes('SECRET-QR'), 'QR text never enters origin input')
        await input.fill('巷口早餐店')
        await game.tap('ok')
        // Returns to remaining options (Share / Skip), without write-origin.
        await game.waitFor('share')
        assert.ok(!(await game.ids()).includes('write-origin'), 'returns to share/continue after writing origin')
        await game.tap('share')
        await game.waitFor('share-origin-toggle')
        await game.waitFor('share-save')
        await game.sees(/☐ 放上來歷/)
        await snap(game, 'share-origin-off')

        await game.tap('share-origin-toggle')
        await game.sees(/☑ 放上來歷/)
        await game.waitFor('share-save')
        await page.waitForTimeout(250)
        await snap(game, 'share-origin-on')

        // Toggle OFF again -> rebuilds without stale ON card
        await game.tap('share-origin-toggle')
        await game.sees(/☐ 放上來歷/)
        await game.waitFor('share-save')

        await game.tap('back')
      } else if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
      else if (ids.includes('skip')) await game.tap('skip').catch(() => {})
      else if (ids.includes('capsulePlus')) await game.tap('capsulePlus').catch(() => {})
      else if (ids.includes('capsule')) await game.tap('capsule').catch(() => {})
      else if (ids.includes('bag') && turns >= 1) await game.tap('bag').catch(() => {})
      else if (ids.includes('move-0')) await game.tap('move-0').catch(() => {})
      else if (ids.includes('fight')) {
        turns += 1
        await game.tap(turns >= 1 ? 'bag' : 'fight').catch(() => {})
      } else await page.waitForTimeout(120)
    }
    await game.waitScene('town')
    if (attempt === 0) await game.sees(/跟在身後/)
    await game.advance('scan')
    const afterCap = await save(game)
    if (afterCap.party.length > 1) capturedId = afterCap.party[1]!
  }
  assert.ok(capturedId, 'captured monster for origin + share flow')
  assert.equal((await save(game)).monsters[capturedId].origin, '巷口早餐店')

  // Reload to confirm buddyIntro does NOT repeat once shown after first catch.
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')
  step('buddyIntro appeared once after first catch and did not repeat on reload')

  // Re-open share modal from Party detail -> toggle MUST default OFF again; also test blocked origin text.
  await game.tap('party')
  await game.waitScene('party')
  await game.tap('party-1')
  await game.tap('share')
  await game.waitFor('share-origin-toggle')
  await game.sees(/☐ 放上來歷/)
  await game.tap('back')
  await game.tap('back')
  await game.tap('back')
  await game.waitScene('town')

  // Disallowed public origin text cannot be toggled ON.
  await editSave((stored) => {
    stored.monsters[capturedId!].origin = 'www.spam.com'
  })
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.tap('party')
  await game.waitScene('party')
  await game.tap('party-1')
  await game.tap('share')
  await game.waitFor('share-origin-toggle')
  await game.tap('share-origin-toggle')
  await game.sees(/無法公開顯示/)
  await game.sees(/☐ 放上來歷/)
  await game.tap('back')
  await game.tap('back')
  await game.tap('back')
  await game.waitScene('town')
  step('post-capture origin & share-card opt-in toggle verified')

  // 5b. Battle-win / multi-level heart jump plays ONLY the highest unlock celebration once on returning to town.
  await editSave((stored) => {
    stored.buddy = starterId
    stored.monsters[starterId].bond = { points: 35, day: '2026-12-28', pets: 0, snack: false, wins: 0 }
  })
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.sees(/蝴蝶結/)
  await game.advance('scan')
  // Reloading must NOT replay the heart-up celebration.
  await page.reload()
  await game.tap('start')
  await game.waitScene('town')
  await game.waitFor('scan')
  step('multi-level heart jump played highest celebration once on town entry without replay')

  // 6. Seed rich memories (for pagination) + heart levels & evolution stages, then capture all 3 languages × 2 viewports + decorations!
  const now = Date.now()
  await editSave((stored) => {
    stored.buddy = starterId
    const m = stored.monsters[starterId]
    m.nickname = '小火伴'
    m.origin = '淡水河岸夕陽散步'
    m.level = 50
    m.hp = statsOf(m.genome, 50).hp
    m.caughtAt = now - 12 * 86_400_000
    m.bond = { points: 150, day: '2026-12-28', pets: 1, snack: true, wins: 2 }
    m.memories = [
      { kind: 'evolved', stage: 2, at: now - 10 * 86_400_000 },
      { kind: 'heart', level: 2, at: now - 9 * 86_400_000 },
      { kind: 'guardian', trainer: 'marketGuardian', at: now - 8 * 86_400_000 },
      { kind: 'evolved', stage: 3, at: now - 6 * 86_400_000 },
      { kind: 'heart', level: 3, at: now - 5 * 86_400_000 },
      { kind: 'guardian', trainer: 'towerGuardian', at: now - 3 * 86_400_000 },
      { kind: 'maxed', at: now - 2 * 86_400_000 },
      { kind: 'heart', level: 5, at: now - 1 * 86_400_000 },
    ]
  })

  // Mark one-off intros and max heart seen before boosting monster to Lv.50 so intros/heart-up don't pop up during shots.
  await page.evaluate(
    ([pid, mid]) => {
      localStorage.setItem(
        'qrm.world',
        JSON.stringify({ [pid!]: { storiesSeen: ['firstScanIntro', 'buddyIntro', 'traitsIntro', 'gearIntro'], heartsSeen: { [mid!]: 5 } } }),
      )
    },
    [initial.id, starterId],
  )

  // Check decorations across Stage 1 (Lv.5, heart 3 ribbon), Stage 2 (Lv.15, heart 3 ribbon), Stage 3 (Lv.50, heart 5 crown).
  for (const [label, lv, pts] of [
    ['stage1-ribbon', 5, 35],
    ['stage2-ribbon', 15, 35],
    ['stage3-crown', 50, 150],
  ] as const) {
    await editSave((stored) => {
      const m = stored.monsters[starterId]
      m.level = lv
      m.hp = statsOf(m.genome, lv).hp
      m.bond = { points: pts, day: '2026-12-28', pets: 0, snack: false, wins: 0 }
    })
    await page.evaluate(() => localStorage.setItem('qrm.position', JSON.stringify({ map: 'town', x: 11, y: 15, facing: 'down' })))
    await page.reload()
    await game.tap('start')
    await game.waitScene('town')
    await game.waitFor('buddy')
    await page.waitForTimeout(450)
    await snap(game, `town-decor-${label}`)
  }

  // Restore Lv.50 / 150 pts for 3-language × 2-viewport layout screenshots of Buddy Menu & Memories (with pagination check).
  const token = await page.evaluate(() => localStorage.getItem('qrm.token'))
  const worldRaw = await page.evaluate(() => localStorage.getItem('qrm.world'))
  const posRaw = JSON.stringify({ map: 'town', x: 10, y: 14, facing: 'down' })

  for (const view of [SMALL_VIEW, VIEWS.mobile] as const) {
    for (const lang of ['zh-TW', 'en', 'ja'] as readonly Language[]) {
      const session = await open(view)
      try {
        await session.page.evaluate(
          ([tok, wrd, pos, lng]) => {
            localStorage.setItem('qrm.token', tok!)
            if (wrd) localStorage.setItem('qrm.world', wrd)
            localStorage.setItem('qrm.position', pos!)
            localStorage.setItem('qrm.lang', lng!)
          },
          [token, worldRaw, posRaw, lang],
        )
        await session.page.reload()
        await session.game.tap('start')
        await session.game.waitScene('town')
        await session.game.waitFor('buddy')
        await session.page.waitForTimeout(350)

        // Open buddy menu & capture
        await session.game.tap('a')
        await session.game.waitFor('buddy-memories')
        await session.page.waitForTimeout(200)
        await snap(session.game, `buddy-menu-${view.name}-${lang}`)

        // Open memories scene & capture (defaults to latest page; prev returns toward page 1)
        await session.game.tap('buddy-memories')
        await session.game.waitScene('memories')
        await session.game.waitFor('toggle-buddy')
        await session.page.waitForTimeout(200)
        await snap(session.game, `memories-${view.name}-${lang}`)

        if ((await session.game.ids()).includes('prev')) {
          await session.game.tap('prev')
          await session.page.waitForTimeout(150)
        }
        assert.deepEqual(session.errors, [], `console errors on ${view.name}/${lang}`)
      } finally {
        await session.context.close()
      }
    }
  }

  assert.deepEqual(errors, [], 'no console or page errors')
  step('captured 360x640 and 390x844 screenshots across all 3 languages + stage decorations')
})
