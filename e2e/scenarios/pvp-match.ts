/** A whole match between two browsers, a rematch, a forfeit and the opponent leaving. */
import assert from 'node:assert/strict'
import { save } from '../actions.ts'
import { scenario } from '../harness.ts'
import { act, addBench, createRoom, enterCode, forfeit, noErrors, signUp } from '../pvp.ts'

await scenario(
  async (context) => {
    const host = await signUp(context, 'Ann', 'mobile', 'fire')
    const guest = await signUp(context, 'Ben', 'desktop', 'water')
    await addBench(context, host)
    await addBench(context, guest)
    await host.game.shot('lobby')

    const code = await createRoom(host)
    await host.page.waitForTimeout(600)
    await host.game.shot('waiting')
    await host.game.tap('share')
    const link = await host.game.until('the share link', async () => {
      const text = await host.page.evaluate<string>('navigator.clipboard.readText()')
      return text.includes('room=') && text
    })
    assert.equal(link, `${context.url}/?room=${code}`)
    await enterCode(guest, code)
    await host.game.waitFor('fight')
    await guest.game.waitFor('fight')
    await host.game.sees(/Ben/)
    await guest.game.sees(/Ann/)
    await host.game.shot('battle')
    context.step('matched by room code')

    await host.game.tap('fight')
    await host.game.tap('move-0')
    await host.game.sees(/等待對手/)
    // Giving up stays possible while waiting.
    await host.game.waitFor('forfeit')
    await host.game.shot('waiting-turn')
    await host.game.sees(/^([1-9]|10)$/, 20000)
    await host.game.shot('countdown')
    context.step('showed the wait and the countdown')

    // The first turn ran down while we watched; play the rest out.
    let replaced = false
    for (let i = 0; i < 400; i++) {
      const [a, b] = [await host.game.ids(), await guest.game.ids()]
      if (a.includes('rematch') && b.includes('rematch')) break
      for (const player of [host, guest]) {
        if ((await player.game.ids()).some((id) => id.startsWith('member-'))) {
          replaced = true
          await player.game.shot('replace')
        }
        await act(player.game)
      }
      await host.page.waitForTimeout(150)
    }
    assert.ok(replaced, 'someone chose a replacement')
    await host.game.waitFor('rematch')
    await guest.game.waitFor('rematch')
    await host.page.waitForTimeout(400)
    await host.game.shot('result')
    await guest.game.shot('result')
    const [a, b] = [await save(host.game), await save(guest.game)]
    assert.equal(a.pvp.wins + b.pvp.wins, 1)
    assert.equal(a.pvp.losses + b.pvp.losses, 1)
    context.step('played a match to the end')

    await host.game.tap('rematch')
    await guest.game.sees(/想再戰/)
    await guest.game.shot('rematch-offer')
    await guest.game.tap('rematch')
    await host.game.waitFor('fight')
    await guest.game.waitFor('fight')
    context.step('started a rematch')

    await host.game.tap('forfeit')
    await host.game.shot('forfeit-confirm')
    await host.game.tap('back')
    await forfeit(host)
    await host.game.sees(/你輸了/, 20000)
    await guest.game.sees(/勝利/, 20000)
    context.step('forfeited after confirming')

    await guest.game.tap('leave')
    await guest.game.waitScene('lobby')
    await host.game.sees(/對手已經離開/)
    await host.game.shot('foe-left')
    await host.game.tap('leave')
    await host.game.waitScene('lobby')
    await host.game.sees(/勝 \d+\s+敗 \d+/)
    context.step('returned to the lobby')
    noErrors(host, guest)
  },
  { PVP_TURN_MS: '16000' },
)
