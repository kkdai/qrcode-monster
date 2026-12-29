/**
 * First-catch onboarding flow (issue #30):
 * 1. Fresh mobile player: 2-line title subtitle, prefilled default name, firstScanIntro & bouncing arrow,
 *    scan sample hint -> sample 1 -> opening hint -> golden `catch` button (without ever opening `bag`) ->
 *    first catch -> back to town (arrow gone, buddyIntro appears).
 * 2. Fresh mobile player defeats first scanned monster instead of catching -> sees win hint with rescan ->
 *    immediately rescans same QR and catches -> same-day rescan is then blocked by cooldown; also verifies
 *    greyed-out `catch` button when out of both frames.
 * 3. 360x640 layout check across all 3 languages (zh-TW, en, ja) for Title, Town, Scan, and Battle Menu.
 */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { statsOf, type Language } from '../../shared/src/index.ts'
import { fight, save } from '../actions.ts'
import type { Game, Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

const DEFAULT_NAMES: Record<Language, string> = {
  'zh-TW': '小訓練家',
  en: 'Rookie',
  ja: 'ルーキー',
}

async function settled(game: Game, name: string) {
  await game.page.waitForTimeout(350)
  await game.shot(name)
}

await scenario(async ({ dataDir, open, step }) => {
  // 1. Fresh mobile player: Title -> default name -> Town (firstScanIntro + arrow) -> Scan -> Sample 1 -> Catch (never opening bag) -> Town (arrow gone + buddyIntro).
  {
    const { context, game, page, errors } = await open(VIEWS.mobile)
    await game.waitScene('title')
    await game.waitFor('start')
    await game.sees(/掃 QR → 遇見怪獸 → 收服牠/)
    await game.sees(/免費・免安裝・免註冊/)
    await settled(game, 'fc-01-title')

    await game.tap('start')
    await game.waitScene('intro')
    await game.advance('ok')
    const input = page.locator('input[type=text]')
    assert.equal(await input.inputValue(), '小訓練家', 'name input is prefilled with zh-TW default name')
    await settled(game, 'fc-02-name')
    // Press OK directly without editing.
    await game.tap('ok')
    await game.tap('starter-fire')
    await game.tap('yes')

    await game.waitScene('town')
    await game.sees(/按下面的『掃描』，找一張 QR Code，抓你的第一隻怪獸/)
    assert.ok(!(await game.texts()).some((text) => /跟在身後/.test(text)), 'buddyIntro must not show before first catch')
    await settled(game, 'fc-03-town-intro')
    await game.advance('scan')

    // Golden bouncing arrow appears above Scan until first catch (in addition to the d-pad's down glyph).
    await game.until('scan arrow present', async () => (await game.texts()).filter((text) => text.trim() === '▼').length === 2)
    await settled(game, 'fc-04-town-arrow')

    await game.tap('scan')
    await game.waitScene('scan')
    await game.waitFor('sample-1')
    await game.sees(/手邊沒有 QR？先試試範例/)
    await settled(game, 'fc-05-scan')

    await game.tap('sample-1')
    await game.waitScene('battle')
    await game.waitFor('catch')
    await game.sees(/按『收服』，把牠抓起來吧/)
    await game.sees(/^收服$/)
    await game.sees(/封印框 ×5・一定抓得到！/)
    await settled(game, 'fc-06-battle-catch')

    // Opening Moves and returning must keep firstCatchOpen in the top message box.
    await game.tap('fight')
    await game.waitFor('back')
    await game.tap('back')
    await game.waitFor('catch')
    await game.sees(/按『收服』，把牠抓起來吧/)

    // Catch directly from root menu without ever opening bag.
    await game.tap('catch')
    await game.until('reached town after first catch', async () => {
      if ((await game.scene()).split(',').includes('town')) return true
      const ids = await game.ids()
      if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
      else if (ids.includes('skip')) await game.tap('skip').catch(() => {})
      return false
    })

    // Back in town: buddyIntro now appears once, and the golden scan arrow is gone (only d-pad's ▼ remains).
    await game.sees(/跟在身後/)
    await settled(game, 'fc-07-buddy-intro')
    await game.advance('scan')
    await page.waitForTimeout(300)
    assert.equal(
      (await game.texts()).filter((text) => text.trim() === '▼').length,
      1,
      'golden arrow disappears after first catch',
    )
    await settled(game, 'fc-08-town-after-catch')

    const me = await save(game)
    assert.equal(me.name, '小訓練家')
    assert.equal(me.party.length, 2, 'caught first monster without opening bag')
    assert.deepEqual(errors, [], 'flow 1 console errors')
    await context.close()
    step('flow 1: fresh mobile player caught first monster via catch button without opening bag')
  }

  // 2. Defeat first scanned monster instead of catching -> win hint -> rescan same QR immediately & catch -> cooldown restored; also verify greyed-out catch button when out of frames.
  {
    const { context, game, page, errors } = await open(VIEWS.mobile)
    await game.waitScene('title')
    await game.tap('start')
    await game.advance('ok')
    await game.tap('ok')
    await game.tap('starter-fire')
    await game.tap('yes')
    await game.waitScene('town')
    await game.advance('scan')

    const initial = await save(game)
    const file = join(dataDir, `${initial.id}.json`)
    const edit = async (change: (stored: any) => void) => {
      const stored = JSON.parse(await readFile(file, 'utf8'))
      change(stored)
      await writeFile(file, JSON.stringify(stored))
    }
    // Keep below FIRST_CATCH_MAX_LEVEL (10) so rescan is allowed; Fire has type advantage over Sample 1 (Wood).
    await edit((stored) => {
      const lead = stored.monsters[stored.party[0]]
      lead.level = 7
      lead.hp = statsOf(lead.genome, 7).hp
    })
    await page.reload()
    await game.tap('start')
    await game.waitScene('town')
    await game.waitFor('scan')

    await game.tap('scan')
    await game.waitScene('scan')
    await game.tap('sample-1')
    await game.waitScene('battle')
    await game.waitFor('fight')

    // Defeat the wild monster with moves instead of catching it.
    let sawWinHint = false
    while ((await game.scene()).includes('battle')) {
      const ids = await game.ids()
      if (ids.length === 1 && ids[0] === 'next') {
        if (!sawWinHint) {
          // Wait for short result text like "勝利！" (84ms) to finish typing before checking it.
          await page.waitForTimeout(150)
          const texts = await game.texts()
          if (texts.some((text) => /勝利！/.test(text))) {
            await game.tap('next').catch(() => {})
            await game.sees(/牠走了…下次按『收服』就能帶牠回家！同一張 QR 可以再掃一次/)
            sawWinHint = true
            await settled(game, 'fc-09-win-hint')
          }
        }
        await game.tap('next').catch(() => {})
      } else if (ids.includes('skip')) await game.tap('skip').catch(() => {})
      else if (ids.includes('move-1')) await game.tap('move-1').catch(() => {})
      else if (ids.includes('move-0')) await game.tap('move-0').catch(() => {})
      else if (ids.includes('fight')) await game.tap('fight').catch(() => {})
      else await page.waitForTimeout(120)
    }
    assert.ok(sawWinHint, 'saw first-catch win hint with rescan notice')
    await game.waitScene('town')
    await game.advance('scan')
    assert.equal((await save(game)).party.length, 1, 'still has only starter after knocking out wild foe')

    // Immediately rescan the SAME QR (sample-1) and catch it!
    await game.tap('scan')
    await game.waitScene('scan')
    await game.tap('sample-1')
    await game.waitScene('battle')
    await game.waitFor('catch')
    await game.tap('catch')
    await game.until('town after rescan catch', async () => {
      if ((await game.scene()).split(',').includes('town')) return true
      const ids = await game.ids()
      if (ids.length === 1 && ids[0] === 'next') await game.tap('next').catch(() => {})
      else if (ids.includes('skip')) await game.tap('skip').catch(() => {})
      return false
    })
    await game.advance('scan')
    assert.equal((await save(game)).party.length, 2, 'caught on immediate rescan')

    // Same day after catching: scanning sample-1 again is blocked by cooldown!
    await game.tap('scan')
    await game.waitScene('scan')
    await game.tap('sample-1')
    await game.sees(/今天已經掃過|明天再來/)
    await settled(game, 'fc-10-cooldown')
    await game.advance('back')
    await game.tap('back')
    await game.waitScene('town')

    // Verify greyed-out `catch` button when player has 0 capsules & 0 capsulePlus (post first-catch).
    await edit((stored) => {
      stored.items.capsule = 0
      stored.items.capsulePlus = 0
    })
    await page.reload()
    await game.tap('start')
    await game.waitScene('town')
    await game.waitFor('scan')
    await game.tap('scan')
    await game.waitScene('scan')
    await game.tap('sample-2')
    await game.waitScene('battle')
    await game.waitFor('fight')
    assert.ok(!(await game.ids()).includes('catch'), 'catch target is disabled when out of all frames')
    await game.sees(/^收服$/)
    await game.sees(/^封印框 ×0$/)
    // Tap the greyed-out catch area (above fight button) to verify shop hint appears in the message box.
    const fightTarget = await game.waitFor('fight')
    await page.touchscreen.tap(fightTarget.x + fightTarget.w, fightTarget.y - 34)
    await game.sees(/商店/)
    await settled(game, 'fc-11-no-frames')
    // Running from a second new QR can finish the daily scan quest, so advance any result dialog back to town.
    await fight(game, 'run')

    assert.deepEqual(errors, [], 'flow 2 console errors')
    await context.close()
    step('flow 2: win hint, immediate rescan catch, post-catch cooldown, and out-of-frames grey catch button verified')
  }

  // 3. 360x640 layout check across all 3 languages (zh-TW, en, ja): Title, Town, Scan, Battle Menu.
  for (const lang of ['zh-TW', 'en', 'ja'] as readonly Language[]) {
    const { context, game, page, errors } = await open(SMALL_VIEW)
    try {
      await page.evaluate((l) => localStorage.setItem('qrm.lang', l), lang)
      await page.reload()
      await game.waitScene('title')
      await game.waitFor('start')
      await settled(game, `fc-360-title-${lang}`)

      await game.tap('start')
      await game.waitScene('intro')
      await game.advance('ok')
      assert.equal(await page.locator('input[type=text]').inputValue(), DEFAULT_NAMES[lang], `${lang} default name`)
      await game.tap('ok')
      await game.tap('starter-wood')
      await game.tap('yes')

      await game.waitScene('town')
      await game.advance('scan')
      await settled(game, `fc-360-town-${lang}`)

      await game.tap('scan')
      await game.waitScene('scan')
      await game.waitFor('sample-1')
      await settled(game, `fc-360-scan-${lang}`)

      await game.tap('sample-1')
      await game.waitScene('battle')
      await game.waitFor('catch')
      await settled(game, `fc-360-battle-${lang}`)

      await game.tap('run')
      await game.waitScene('town')
      assert.deepEqual(errors, [], `360x640 ${lang} console errors`)
    } finally {
      await context.close()
    }
  }
  step('flow 3: captured 360x640 screenshots across zh-TW, en, ja for title, town, scan, and battle menu')
})
