/** Stage 4-B Part 1 e2e: explicit Add Friend button (3 states x 3 langs x 2 sizes), live invite timeout & accept, 8 pixel stickers, and long-name Town HUD. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { STARTERS, statsOf } from '../../shared/src/index.ts'
import { newPlayer, save } from '../actions.ts'
import { type Game, type Viewport } from '../driver.ts'
import { VIEWS, scenario } from '../harness.ts'

const SMALL_VIEW: Viewport = { name: 'small', width: 360, height: 640, touch: true, scale: 2 }

/** Waits for the 160ms scene fade-in to finish so screenshots are always at full brightness. */
async function shotSettled(game: Game, name: string) {
  await game.page.waitForTimeout(400)
  await game.shot(name)
}

await scenario(
  async ({ url, dataDir, step, open }) => {
    // Browser A (Alice): 12-char long name + 3 monsters (triggers red backup dot in Town HUD) + both titles.
    const alice = await open(VIEWS.mobile)
    const longName = '星光訓練家小艾莉絲的傳說'
    await newPlayer(alice.game, longName, 'fire')
    await alice.game.waitScene('town')

    const aliceInit = await save(alice.game)
    const aliceFile = join(dataDir, `${aliceInit.id}.json`)
    const stored = JSON.parse(await readFile(aliceFile, 'utf8'))
    stored.trainersBeaten = ['rookie', 'marketGuardian', 'harborGuardian', 'arcadeGuardian', 'mountainGuardian', 'towerGuardian']
    stored.families = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [String(i), 3]))
    const seededParty = [
      { id: stored.party[0] as string, genome: STARTERS.fire, level: 25 },
      { id: 'party-water', genome: STARTERS.water, level: 28 },
      { id: 'party-wood', genome: STARTERS.wood, level: 32 },
    ]
    for (const m of seededParty) {
      stored.monsters[m.id] = { id: m.id, genome: m.genome, level: m.level, exp: 0, hp: statsOf(m.genome, m.level).hp, caughtAt: 1 }
    }
    stored.party = seededParty.map((m) => m.id)
    await writeFile(aliceFile, JSON.stringify(stored))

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
      [aliceInit.id as string],
    )
    await alice.page.reload()
    await alice.game.waitScene('title')
    await alice.game.tap('start')
    await alice.game.waitScene('town')
    await alice.game.waitFor('scan')
    await shotSettled(alice.game, 's4b1-01-town-longname-hud')
    step('Alice loaded town with 12-char name and red backup dot cleanly truncated')

    // Alice issues her card.
    await alice.game.tap('menu')
    await alice.game.waitScene('menu')
    await alice.game.tap('trainer-card')
    await alice.game.waitScene('my-card')
    await alice.game.waitFor('make-card-img')
    const aliceCardId = (await save(alice.game)).card.id as string
    await alice.game.tap('back')
    await alice.game.waitScene('menu')
    await alice.game.tap('back')
    await alice.game.waitScene('town')

    // Browser B (Bob): creates player & issues card.
    const bob = await open(VIEWS.mobile)
    await newPlayer(bob.game, '阿柏', 'water')
    await bob.game.waitScene('town')
    await bob.game.tap('menu')
    await bob.game.waitScene('menu')
    await bob.game.tap('trainer-card')
    await bob.game.waitScene('my-card')
    await bob.game.waitFor('make-card-img')
    const bobCardId = (await save(bob.game)).card.id as string
    await bob.game.tap('back')
    await bob.game.waitScene('menu')
    await bob.game.tap('back')
    await bob.game.waitScene('town')

    const bobToken = await bob.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token'))
    const aliceToken = await alice.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.token'))
    const aliceWorld = await alice.page.evaluate(() => (globalThis as unknown as { localStorage: { getItem(k: string): string } }).localStorage.getItem('qrm.world'))

    // Helper: capture CardView's Add Friend button state across 3 languages x 2 sizes using two persistent contexts.
    const shotCardViewStates = async (stateTag: 'none' | 'pending' | 'friend', cardToView: string) => {
      let navSeq = 0
      for (const view of [VIEWS.mobile, SMALL_VIEW]) {
        const ctx = await open(view)
        for (const lang of ['zh-TW', 'en', 'ja'] as const) {
          navSeq += 1
          await ctx.page.evaluate(
            ([t, l]) => {
              const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
              s.setItem('qrm.token', t!)
              s.setItem('qrm.lang', l!)
            },
            [bobToken, lang],
          )
          await ctx.page.goto(`${url}/?e2e&st=${stateTag}-${navSeq}#card=${cardToView}`)
          await ctx.game.waitScene('card-view')
          await ctx.game.waitFor('challenge-card')
          await shotSettled(ctx.game, `s4b1-add-${stateTag}-${view.width}-${lang}`)
        }
        assert.deepEqual(ctx.errors, [], `${stateTag} ${view.width} errors`)
        await ctx.context.close()
      }
    }

    // State 1 (none): viewing Alice's card does NOT auto-add friend; "Add Friend" button is shown across 3 langs x 2 sizes.
    await shotCardViewStates('none', aliceCardId)
    assert.equal((await save(bob.game)).friends.pendingCount, 0, 'viewing card alone does not auto-add friend')

    // Bob opens Alice's card in-game and explicitly presses "Add Friend" -> becomes pending!
    await bob.game.tap('scan')
    await bob.game.waitScene('scan')
    await bob.game.tap('type')
    await bob.page.locator('input[type=text]').fill(`${url}/#card=${aliceCardId}`)
    await bob.game.tap('ok')
    await bob.game.waitScene('card-view')
    await bob.game.waitFor('add-friend')
    await bob.game.tap('add-friend')
    await bob.game.sees(/待對方掃你/)
    await bob.game.tap('back-town')
    await bob.game.waitScene('town')

    // State 2 (pending): capture across 3 langs x 2 sizes.
    await shotCardViewStates('pending', aliceCardId)

    // Bob checks Friends -> Pending tab shows Alice!
    await bob.game.tap('menu')
    await bob.game.waitScene('menu')
    await bob.game.tap('friends')
    await bob.game.waitScene('friends')
    await bob.game.waitFor('tab-pending')
    await bob.game.tap('tab-pending')
    await bob.game.waitFor('friend-remove-0')
    await shotSettled(bob.game, 's4b1-02-friends-pending')
    await bob.game.tap('back')
    await bob.game.waitScene('menu')
    await bob.game.tap('back')
    await bob.game.waitScene('town')
    step('explicit Add Friend created one-way pending state and screenshots')

    // Alice opens Bob's card and presses "Add Friend" -> mutual friends!
    await alice.game.tap('scan')
    await alice.game.waitScene('scan')
    await alice.game.tap('type')
    await alice.page.locator('input[type=text]').fill(`${url}/#card=${bobCardId}`)
    await alice.game.tap('ok')
    await alice.game.waitScene('card-view')
    await alice.game.waitFor('add-friend')
    await alice.game.tap('add-friend')
    await alice.game.sees(/成為好友/)
    await alice.game.tap('back-town')
    await alice.game.waitScene('town')

    // State 3 (friend): capture across 3 langs x 2 sizes, then reconnect Bob's live socket.
    await shotCardViewStates('friend', aliceCardId)
    await bob.page.reload()
    await bob.game.waitScene('title')
    await bob.game.tap('start')
    await bob.game.waitScene('town')
    step('captured Add Friend button in all 3 states across 3 languages x 2 sizes')

    // Alice rotates her card -> Bob STILL sees Alice as mutual friend and can challenge her clone!
    await alice.game.tap('menu')
    await alice.game.waitScene('menu')
    await alice.game.tap('trainer-card')
    await alice.game.waitScene('my-card')
    await alice.game.tap('rotate-card')
    await alice.game.tap('yes')
    await alice.game.sees(/已換發新名片/)
    await alice.game.tap('back')
    await alice.game.waitScene('menu')

    await bob.game.tap('menu')
    await bob.game.waitScene('menu')
    await bob.game.tap('friends')
    await bob.game.waitScene('friends')
    await bob.game.waitFor('friend-clone-0')
    await shotSettled(bob.game, 's4b1-03-friends-mutual')

    await bob.game.tap('friend-clone-0')
    await bob.game.waitScene('battle')
    await bob.game.waitFor('fight')
    await bob.game.tap('forfeit')
    await bob.game.tap('yes')
    await bob.game.waitFor('leave')
    await bob.game.tap('leave')
    await bob.game.waitScene('town')
    await bob.game.waitFor('scan')
    step('mutual friendship survived card rotation and clone battle worked from Friends')

    // Invite timeout / silent skip test: Alice invites Bob -> Bob skips -> after timeout Alice sees "對方沒有回應。" and can return!
    await alice.game.tap('friends')
    await alice.game.waitScene('friends')
    await alice.game.waitFor('friend-invite-0')
    await alice.game.tap('friend-invite-0')
    await alice.game.waitScene('lobby')
    await alice.game.waitFor('cancel')

    await bob.game.waitFor('invite-skip')
    await shotSettled(bob.game, 's4b1-04-town-live-invite')
    await bob.game.tap('invite-skip')
    await bob.game.waitFor('scan')

    // Wait for invite timeout -> Alice's Lobby leaves waiting and shows "對方沒有回應。"
    await alice.game.waitFor('create')
    await alice.game.sees(/對方沒有回應/)
    await shotSettled(alice.game, 's4b1-07-invite-timeout')
    await alice.game.tap('back')
    await alice.game.waitScene('town')
    await alice.game.advance('scan')
    step('verified invite skip stays silent and timeout cancels waiting with no-reply notice')

    // Now Alice invites Bob again -> Bob accepts -> BOTH enter live PvP!
    await alice.game.tap('menu')
    await alice.game.waitScene('menu')
    await alice.game.tap('friends')
    await alice.game.waitScene('friends')
    await alice.game.waitFor('friend-invite-0')
    await alice.game.tap('friend-invite-0')
    await alice.game.waitScene('lobby')
    await alice.game.waitFor('cancel')

    await bob.game.waitFor('invite-accept')
    await bob.game.tap('invite-accept')

    await Promise.all([alice.game.waitScene('battle'), bob.game.waitScene('battle')])
    await Promise.all([alice.game.waitFor('emote-open'), bob.game.waitFor('emote-open')])
    step('live friend invite opened real-time PvP battle for both players')

    // Alice opens the 8-sticker pixel emote picker, sends Heart (#5), then hits 3s cooldown!
    await alice.game.tap('emote-open')
    await alice.game.waitFor('emote-5')
    await shotSettled(alice.game, 's4b1-05-emote-picker')
    await alice.game.tap('emote-5')
    await bob.page.waitForTimeout(220)
    await bob.game.shot('s4b1-06-battle-emote-bubble')

    await alice.game.tap('emote-open')
    await alice.game.sees(/請稍等一下/)
    await bob.game.tap('emote-mute')
    await bob.game.sees(/已靜音對手的表情貼/)

    // End live PvP cleanly.
    await bob.game.tap('forfeit')
    await bob.game.tap('yes')
    await Promise.all([alice.game.waitFor('leave'), bob.game.waitFor('leave')])
    await Promise.all([alice.game.tap('leave'), bob.game.tap('leave')])
    await Promise.all([alice.game.waitScene('lobby'), bob.game.waitScene('lobby')])
    await Promise.all([alice.game.tap('back'), bob.game.tap('back')])
    await Promise.all([alice.game.waitScene('town'), bob.game.waitScene('town')])
    step('tested 8 pixel battle stickers, 3s cooldown, and mute toggle')

    // Screenshot Friends screen across 3 languages x 2 sizes, plus Town long-name HUD in en/ja.
    for (const view of [VIEWS.mobile, SMALL_VIEW]) {
      const b = await open(view)
      for (const lang of ['zh-TW', 'en', 'ja'] as const) {
        await b.page.evaluate(
          ([t, l]) => {
            const s = (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage
            s.setItem('qrm.token', t!)
            s.setItem('qrm.lang', l!)
          },
          [bobToken, lang],
        )
        await b.page.reload()
        await b.game.waitScene('title')
        await b.game.tap('start')
        await b.game.waitScene('town')
        await b.game.advance('menu')
        await b.game.tap('menu')
        await b.game.waitScene('menu')
        await b.game.tap('friends')
        await b.game.waitScene('friends')
        await b.game.waitFor('friend-clone-0')
        await shotSettled(b.game, `s4b1-${view.width}-${lang}-friends`)
      }
      assert.deepEqual(b.errors, [], `${view.width} friends errors`)
      await b.context.close()
    }
    for (const lang of ['en', 'ja'] as const) {
      const a = await open(SMALL_VIEW)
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
      await a.game.advance('scan')
      await shotSettled(a.game, `s4b1-360-${lang}-town-hud`)
      assert.deepEqual(a.errors, [], `360 ${lang} town hud errors`)
      await a.context.close()
    }
    step('verified Friends across 3 languages x 2 sizes and Town long-name HUD')

    // Verify toggling invite opt-out and removing friend via UI.
    await bob.game.tap('menu')
    await bob.game.waitScene('menu')
    await bob.game.tap('friends')
    await bob.game.waitScene('friends')
    await bob.game.waitFor('toggle-invites')
    await bob.game.tap('toggle-invites')
    await bob.game.sees(/已關閉接收好友即時對戰邀請/)
    await bob.game.tap('friend-remove-0')
    await bob.game.tap('yes')
    await bob.game.sees(/已移除好友/)
    assert.equal((await save(bob.game)).friends.count, 0)
    assert.equal((await save(alice.game)).friends.count, 0)
    step('verified invite opt-out toggle and mutual friend removal')

    assert.deepEqual(alice.errors, [], 'alice console errors')
    assert.deepEqual(bob.errors, [], 'bob console errors')
  },
  { FRIEND_INVITE_EXPIRE_MS: '4000', CARD_LOOKUP_PER_MINUTE: '120', FRIEND_LIST_PER_MINUTE: '120' },
)
