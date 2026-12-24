/** Reloads, lost networks, an opponent who never returns and a server restart. */
import assert from 'node:assert/strict'
import { enterTower, save } from '../actions.ts'
import { scenario } from '../harness.ts'
import { createRoom, match, noErrors, reopen, signUp, type Player } from '../pvp.ts'

/** The browser itself logs refused connections while it is cut off. Nothing else is excused. */
async function whileCutOff(players: Player[], run: () => Promise<void>) {
  const before = players.map((player) => player.errors.length)
  await run()
  players.forEach((player, i) => {
    const added = player.errors.splice(before[i]!)
    player.errors.push(...added.filter((text) => !/WebSocket|ERR_CONNECTION|ERR_INTERNET_DISCONNECTED/.test(text)))
  })
}

const offline = (player: Player, on: boolean) => player.context.setOffline(on)

await scenario(async (context) => {
    const host = await signUp(context, 'Fay', 'mobile', 'fire')
    const guest = await signUp(context, 'Gus', 'desktop', 'water')

    // Losing the connection while waiting frees the lobby.
    await createRoom(host)
    await whileCutOff([host], async () => {
      await offline(host, true)
      await host.game.sees(/已取消等待/)
      await host.game.shot('wait-lost')
      await offline(host, false)
      await host.game.waitOnline()
    })
    context.step('dropped while waiting')

    await match(host, guest)
    await guest.page.reload()
    await guest.game.waitScene('battle')
    await guest.game.waitFor('fight')
    assert.equal(await guest.game.scene(), 'battle', 'no other screen runs under the battle')
    context.step('reloaded mid-battle')

    await whileCutOff([guest], async () => {
      await offline(guest, true)
      await host.game.sees(/對手斷線/)
      await host.game.shot('foe-away')
      await guest.game.sees(/重新連線/)
      await guest.game.shot('offline')
      // A choice made while offline is not lost: it can be made again afterwards.
      await guest.game.tap('fight')
      await guest.game.tap('move-0')
      await offline(guest, false)
      await guest.game.waitOnline()
      await host.game.until('the warning to clear', async () => !(await host.game.texts()).some((text) => /對手斷線/.test(text)))
      await guest.game.tap('fight')
      await guest.game.tap('move-0')
      await host.game.tap('fight')
      await host.game.tap('move-0')
      await guest.game.waitFor('fight')
      await host.game.waitFor('fight')
    })
    context.step('network dropped and returned mid-battle')

    // Away for longer than the limit: told the result on return.
    await whileCutOff([guest], async () => {
      await offline(guest, true)
      await host.game.waitFor('rematch')
      await offline(guest, false)
      await guest.game.waitOnline()
      await guest.game.waitFor('rematch')
      await guest.game.sees(/你輸了/)
      await guest.game.shot('lost-while-away')
    })
    await host.game.tap('leave')
    await guest.game.tap('leave')
    context.step('returned after the time limit')

    await match(host, guest)
    await guest.page.close()
    await host.game.sees(/對手斷線/)
    await host.game.waitFor('rematch')
    await host.game.sees(/勝利/)
    await host.game.tap('rematch')
    await host.game.sees(/對手已經離開/)
    await host.game.tap('leave')
    context.step('opponent left for good')
    noErrors(guest)
    await reopen(context, guest)
    await guest.game.sees(/對戰判定落敗/)
    await guest.game.advance('scan')
    context.step('told the result after closing the page')

    await createRoom(host)
    await whileCutOff([host, guest], async () => {
      await context.server.stop()
      await host.game.sees(/已取消等待/)
      await guest.game.until('guest offline', async () => (await guest.game.linkState()) !== 'online')
      await context.server.start()
      await host.game.waitOnline()
      await guest.game.waitOnline()
      await host.game.waitFor('create')
    })
    context.step('server restarted while waiting')

    const before = (await save(host.game)).pvp
    await enterTower(guest.game)
    await match(host, guest)
    await whileCutOff([host, guest], async () => {
      await context.server.stop()
      await host.game.sees(/重新連線/)
      await guest.game.until('guest offline', async () => (await guest.game.linkState()) !== 'online')
      await context.server.start()
      for (const player of [host, guest]) {
        await player.game.waitOnline()
        await player.game.waitScene('town')
        await player.game.sees(/戰鬥中斷/)
        await player.game.advance('scan')
      }
    })
    assert.deepEqual((await save(host.game)).pvp, before, 'a lost battle changes no record')
    context.step('server restarted mid-battle')
    noErrors(host, guest)
})
