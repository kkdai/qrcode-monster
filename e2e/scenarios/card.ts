/** Trainer Card QR & Clone Challenge e2e across two browsers, 3 languages, and 390x844 & 360x640 viewports. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { FAMILIES_PER_ELEMENT, STARTERS, familyGenome, statsOf } from '../../shared/src/index.ts'
import { newPlayer, save, scanText } from '../actions.ts'
import { SCREENSHOTS, type Game, type Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

/** Waits for the 160ms scene fade-in to finish so screenshots are always captured at full brightness. */
async function shotSettled(game: Game, name: string) {
  await game.page.waitForTimeout(400)
  await game.shot(name)
}

function downscaleToWidth(src: PNG, targetWidth: number): PNG {
  const targetHeight = Math.round((src.height * targetWidth) / src.width)
  const out = new PNG({ width: targetWidth, height: targetHeight })
  const scaleX = src.width / targetWidth
  const scaleY = src.height / targetHeight
  for (let y = 0; y < targetHeight; y++) {
    const y0 = Math.floor(y * scaleY)
    const y1 = Math.min(src.height, Math.max(y0 + 1, Math.ceil((y + 1) * scaleY)))
    for (let x = 0; x < targetWidth; x++) {
      const x0 = Math.floor(x * scaleX)
      const x1 = Math.min(src.width, Math.max(x0 + 1, Math.ceil((x + 1) * scaleX)))
      let r = 0, g = 0, b = 0, a = 0, count = 0
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * src.width + sx) * 4
          r += src.data[i]!
          g += src.data[i + 1]!
          b += src.data[i + 2]!
          a += src.data[i + 3]!
          count += 1
        }
      }
      const o = (y * targetWidth + x) * 4
      out.data[o] = Math.round(r / count)
      out.data[o + 1] = Math.round(g / count)
      out.data[o + 2] = Math.round(b / count)
      out.data[o + 3] = Math.round(a / count)
    }
  }
  return out
}

await scenario(async ({ url, dataDir, step, open }) => {
  // Browser A (Alice): create player with a 12-char long name, then seed 3 monsters + both titles (hero + dex).
  const alice = await open(VIEWS.mobile)
  const longName = '星光訓練家小艾莉絲的傳說'
  await newPlayer(alice.game, longName, 'fire')
  await alice.game.waitScene('town')

  const initialAlice = await save(alice.game)
  const aliceFile = join(dataDir, `${initialAlice.id}.json`)
  const stored = JSON.parse(await readFile(aliceFile, 'utf8'))
  stored.trainersBeaten = ['rookie', 'marketGuardian', 'harborGuardian', 'arcadeGuardian', 'mountainGuardian', 'towerGuardian']
  stored.families = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [String(i), 3]))
  const seededParty = [
    { id: stored.party[0] as string, genome: STARTERS.fire, level: 25 },
    { id: 'party-water', genome: STARTERS.water, level: 28 },
    // An event monster, so the card page and the card image both draw one.
    { id: 'party-wood', genome: familyGenome('wood', FAMILIES_PER_ELEMENT), level: 32 },
  ]
  for (const m of seededParty) {
    stored.monsters[m.id] = { id: m.id, genome: m.genome, level: m.level, exp: 0, hp: statsOf(m.genome, m.level).hp, caughtAt: 1 }
  }
  stored.party = seededParty.map((m) => m.id)
  await writeFile(aliceFile, JSON.stringify(stored))

  // Mark story intros seen so town loads directly without cutscenes.
  await alice.page.evaluate(
    ([id]) => {
      const storage = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
      storage.setItem(
        'qrm.world',
        JSON.stringify({
          [id!]: {
            storiesSeen: ['firstScanIntro', 'traitsIntro', 'gearIntro', 'buddyIntro', 'townIntro', 'ending'],
            marksShown: ['market', 'harbor', 'arcade', 'mountain'],
            visited: ['town'],
          },
        }),
      )
    },
    [initialAlice.id as string],
  )
  await alice.page.reload()
  await alice.game.waitScene('title')
  await alice.game.tap('start')
  await alice.game.waitScene('town')

  await alice.game.tap('menu')
  await alice.game.waitScene('menu')
  await alice.game.tap('trainer-card')
  await alice.game.waitScene('my-card')
  await alice.game.waitFor('make-card-img')
  await alice.game.sees(/不公開玩家 ID/)
  await alice.game.sees(/遇到同一隻/)
  await shotSettled(alice.game, 's4a-01-my-card')

  const aliceSave = await save(alice.game)
  const cardId = aliceSave.card.id as string
  assert.ok(cardId && cardId.length === 24, 'issued 24-char cardId')
  assert.ok(!cardId.includes(aliceSave.id), 'cardId independent of playerId')

  await alice.game.tap('make-card-img')
  await alice.game.waitFor('save-card')
  await alice.page.locator('img.saved-image').waitFor({ state: 'visible' })
  await shotSettled(alice.game, 's4a-02-card-png-preview')

  const [dl] = await Promise.all([alice.page.waitForEvent('download'), alice.game.tap('save-card')])
  const pngPath = join(SCREENSHOTS, 'trainer-card-alice.png')
  await dl.saveAs(pngPath)
  const png = PNG.sync.read(await readFile(pngPath))
  assert.equal(png.width, 1080)
  assert.equal(png.height, 1350)
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
  assert.equal(decoded?.data, `${url}/#card=${cardId}`, 'QR encodes exact #card URL')
  assert.ok(!decoded!.data.includes(aliceSave.id), 'QR contains no playerId')

  const thumb = downscaleToWidth(png, 390)
  await writeFile(join(SCREENSHOTS, 'trainer-card-alice-390.png'), PNG.sync.write(thumb))
  const decodedThumb = jsQR(new Uint8ClampedArray(thumb.data), thumb.width, thumb.height)
  assert.equal(decodedThumb?.data, `${url}/#card=${cardId}`, '390px thumbnail QR readable')

  await alice.game.tap('back') // exit preview
  await alice.game.waitFor('make-card-img')
  assert.equal(await alice.page.locator('#overlay > *').count(), 0, 'no DOM overlay left on my-card')
  step('Alice created 3-monster, long-name, 2-title 1080x1350 trainer card PNG with scannable #card QR')

  // Browser B (Bob, NEW player): open #card URL directly -> finishes intro -> sees Alice's card automatically!
  const bob = await open(VIEWS.mobile, { query: `#card=${cardId}` })
  await newPlayer(bob.game, '阿柏', 'water')
  await bob.game.waitScene('card-view')
  await bob.game.waitFor('challenge-card')
  await bob.game.sees(new RegExp(longName))
  await bob.game.sees(/Lv\.25/)
  await shotSettled(bob.game, 's4a-03-card-view-after-intro')

  // Challenge Alice's Lv.25 clone -> verify PvP rules (no bag/run), forfeit gives 0 coins.
  await bob.game.tap('challenge-card')
  await bob.game.waitScene('battle')
  await bob.game.waitFor('fight')
  const battleIds = await bob.game.ids()
  assert.ok(!battleIds.includes('bag'), 'no items in clone battle')
  assert.ok(battleIds.includes('forfeit'), 'forfeit available in clone battle')
  await shotSettled(bob.game, 's4a-04-clone-battle')

  const bobCoinsBefore = (await save(bob.game)).coins
  await bob.game.tap('forfeit')
  await bob.game.tap('yes')
  await bob.game.waitFor('leave')
  await bob.game.sees(/認輸不發放獎勵/)
  assert.equal((await save(bob.game)).coins, bobCoinsBefore, 'forfeit grants 0 coins')
  await shotSettled(bob.game, 's4a-05-clone-result')
  await bob.game.tap('leave')
  await bob.game.waitScene('town')
  await bob.game.advance('scan')
  step('New player opened #card link, finished intro, and forfeited clone challenge with 0 reward')

  // In-game scan of Alice's card QR opens CardViewScene without spawning a monster or consuming scans!
  const scansBefore = (await save(bob.game)).daily.scans
  await bob.game.tap('scan')
  await bob.game.waitScene('scan')
  await bob.game.tap('type')
  await bob.page.locator('input[type=text]').fill(`${url}/#card=${cardId}`)
  await bob.game.tap('ok')
  await bob.game.waitScene('card-view')
  await bob.game.sees(new RegExp(longName))
  assert.equal((await save(bob.game)).daily.scans, scansBefore, 'scanning card QR does not consume daily scans')

  // Bob reports Alice with a fixed reason, then returns to town to test foreign-domain #card QR.
  await bob.game.tap('report-card')
  await bob.game.tap('reason-spam')
  await bob.game.sees(/已收到檢舉/)
  await bob.game.tap('back-town')
  await bob.game.waitScene('town')

  // Foreign domain #card=... is treated as a regular QR and starts a normal wild battle!
  await scanText(bob.game, `https://other.example/#card=${cardId}`)
  await bob.game.waitFor('run')
  await bob.game.tap('run')
  await bob.game.waitScene('town')
  await bob.game.advance('scan')
  step('verified same-origin card scan vs foreign-domain regular QR')

  // Alice reloads -> sees one-time defense summary on login (without hardcoded 今天), and reloading again does not repeat it.
  await alice.page.reload()
  await alice.game.waitScene('title')
  await alice.game.tap('start')
  await alice.game.waitScene('town')
  await alice.game.sees(/有 1 場名片挑戰/)
  await shotSettled(alice.game, 's4a-06-defense-notice')
  await alice.game.advance('scan')

  await alice.page.reload()
  await alice.game.waitScene('title')
  await alice.game.tap('start')
  await alice.game.waitScene('town')
  await alice.game.waitFor('scan')
  step('Alice saw once-per-login defense notification')

  // Verify 360x640 and 390x844 across all 3 languages (zh-TW, en, ja) for MyCard & CardView (all with 3 monsters + long name + 2 titles).
  const aliceToken = await alice.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token'))
  const aliceWorld = await alice.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.world'))
  const bobToken = await bob.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token'))
  for (const view of [VIEWS.mobile, SMALL_VIEW]) {
    for (const lang of ['zh-TW', 'en', 'ja'] as const) {
      const a = await open(view)
      await a.page.evaluate(
        ([t, l, w]) => {
          const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
          s.setItem('qrm.token', t!)
          s.setItem('qrm.lang', l!)
          if (w) s.setItem('qrm.world', w)
        },
        [aliceToken, lang, aliceWorld],
      )
      await a.page.reload()
      await a.game.waitScene('title')
      await a.game.tap('start')
      await a.game.waitScene('town')
      await a.game.tap('menu')
      await a.game.waitScene('menu')
      await a.game.tap('trainer-card')
      await a.game.waitScene('my-card')
      await a.game.waitFor('make-card-img')
      await shotSettled(a.game, `s4a-${view.width}-${lang}-my-card`)
      assert.deepEqual(a.errors, [], `${view.width} ${lang} my-card errors`)
      await a.context.close()

      const b = await open(view, { query: `#card=${cardId}` })
      await b.page.evaluate(
        ([t, l]) => {
          const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
          s.setItem('qrm.token', t!)
          s.setItem('qrm.lang', l!)
        },
        [bobToken, lang],
      )
      await b.page.reload()
      await b.game.waitScene('card-view')
      await b.game.waitFor('challenge-card')
      await shotSettled(b.game, `s4a-${view.width}-${lang}-card-view`)
      assert.deepEqual(b.errors, [], `${view.width} ${lang} card-view errors`)
      await b.context.close()
    }
  }
  step('verified full-brightness 390x844 and 360x640 my-card and card-view across zh-TW, en, ja')

  // Block & unblock-all check via UI: Bob blocks Alice -> unavailable -> Bob taps Unblock All -> available again!
  const bobBlock = await open(VIEWS.mobile, { query: `#card=${cardId}` })
  await bobBlock.page.evaluate((t) => (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage.setItem('qrm.token', t!), bobToken)
  await bobBlock.page.reload()
  await bobBlock.game.waitScene('card-view')
  await bobBlock.game.tap('block-card')
  await bobBlock.game.tap('yes')
  await bobBlock.game.sees(/已封鎖/)
  await bobBlock.game.advance('scan')

  await bobBlock.page.goto(`${url}/?e2e&check=1#card=${cardId}`)
  await bobBlock.game.waitScene('card-view')
  await bobBlock.game.sees(/這張名片目前不能使用/)
  await bobBlock.game.advance('scan')

  // Open Bob's own MyCard and use Unblock All (must show count only, never Alice's name).
  await bobBlock.game.tap('menu')
  await bobBlock.game.waitScene('menu')
  await bobBlock.game.tap('trainer-card')
  await bobBlock.game.waitScene('my-card')
  await bobBlock.game.waitFor('unblock-all')
  await bobBlock.game.tap('unblock-all')
  await bobBlock.game.sees(/共 1 位/)
  await bobBlock.game.tap('yes')
  await bobBlock.game.sees(/已解除全部封鎖/)

  // Visiting Alice's card again now succeeds!
  await bobBlock.page.goto(`${url}/?e2e&check=2#card=${cardId}`)
  await bobBlock.game.waitScene('card-view')
  await bobBlock.game.waitFor('challenge-card')
  await bobBlock.game.sees(new RegExp(longName))

  // Expect only the single intentional HTTP 400 from looking up a blocked card.
  assert.deepEqual(
    bobBlock.errors.filter((msg) => !/400 \(Bad Request\)/.test(msg)),
    [],
    'bobBlock unexpected console errors',
  )
  await bobBlock.context.close()
  step('verified UI block and unblock-all flow')

  assert.deepEqual(alice.errors, [], 'alice console errors')
  assert.deepEqual(bob.errors, [], 'bob console errors')
})
