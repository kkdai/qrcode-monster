/** Wrong codes, cancelling, quick match and share links. */
import assert from 'node:assert/strict'
import { newPlayer } from '../actions.ts'
import { VIEWS, scenario } from '../harness.ts'
import { createRoom, enterCode, forfeit, noErrors, signUp } from '../pvp.ts'

await scenario(async (context) => {
  const host = await signUp(context, 'Cat', 'mobile', 'fire')
  const guest = await signUp(context, 'Dan', 'desktop', 'wood')

  await enterCode(guest, 'ZZ')
  await guest.game.sees(/房號是 5 碼/)
  await enterCode(guest, 'zzzzz')
  await guest.game.sees(/找不到這個房間/)
  await guest.game.shot('wrong-code')
  context.step('refused wrong codes')

  const cancelled = await createRoom(host)
  await host.game.tap('cancel')
  await host.game.waitFor('create')
  await enterCode(guest, cancelled)
  await guest.game.sees(/找不到這個房間/)
  await host.game.tap('quick')
  await host.page.waitForTimeout(500)
  await host.game.shot('searching')
  await host.game.tap('cancel')
  await host.game.waitFor('create')
  await guest.game.tap('quick')
  await guest.game.waitFor('cancel')
  await guest.page.waitForTimeout(500)
  assert.equal(await guest.game.scene(), 'lobby', 'a cancelled search is not matched')
  context.step('cancelled waiting')

  await host.game.tap('quick')
  await host.game.waitFor('fight')
  await guest.game.waitFor('fight')
  await forfeit(host)
  await host.game.tap('leave')
  await guest.game.tap('leave')
  context.step('quick match')

  // A player with a save opens a share link and lands in the battle.
  const code = await createRoom(host)
  await guest.page.goto(`${context.url}/?e2e&room=${code.toLowerCase()}`)
  await guest.game.waitFor('fight')
  await host.game.waitFor('fight')
  assert.ok(!guest.page.url().includes('room='), 'the code is not joined twice')
  await forfeit(guest)
  await host.game.tap('leave')
  await guest.game.tap('leave')
  context.step('joined from a share link with a save')

  // A new player makes a character first.
  const next = await createRoom(host)
  const fresh = await context.open({ ...VIEWS.mobile, name: 'pvp-Eve' }, { query: `&room=${next}` })
  await newPlayer(fresh.game, 'Eve', 'water')
  await fresh.game.waitFor('fight')
  await host.game.waitFor('fight')
  await fresh.game.shot('joined-after-intro')
  context.step('joined from a share link after the intro')

  noErrors(host, guest, { ...fresh, name: 'Eve' })
})
