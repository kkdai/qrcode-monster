import { afterEach, describe, expect, it } from 'vitest'
import {
  MAX_FRIENDS,
  isFriendHandle,
  upgradeSave,
  type BattleView,
  type CardResponse,
  type FriendScanResponse,
  type FriendsResponse,
  type MyCardResponse,
} from '../../shared/src/index.ts'
import { issueFriendHandle } from '../src/friends.ts'
import type { Store } from '../src/store/types.ts'
import { testServer } from './helpers.ts'

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

describe('friends, live invites, and battle emotes', () => {
  it('requires explicit mutual add-friend, survives card rotation, enforces 100 cap, hides acceptsInvites, and removes on block/remove', async () => {
    server = await testServer({ cardLookupPerMinute: 100, friendListPerMinute: 100 })
    const alice = await server.createPlayer('Alice', 'fire')
    const bob = await server.createPlayer('Bob', 'water')

    const aliceCard1 = ((await server.call('POST', '/api/card', alice.token)).body as MyCardResponse).card.cardId
    const bobCard = ((await server.call('POST', '/api/card', bob.token)).body as MyCardResponse).card.cardId

    // Simply viewing Alice's card does NOT auto-add friend; friendStatus is 'none'.
    const viewed0 = (await server.call('GET', `/api/cards/${aliceCard1}`, bob.token)).body as CardResponse
    expect(viewed0.card.friendStatus).toBe('none')
    expect(((await server.call('GET', '/api/friends?tab=pending', bob.token)).body as FriendsResponse).friends).toHaveLength(0)

    // Bob explicitly presses Add Friend -> Bob sees pending, Alice sees nothing (neither in list nor on Bob's card).
    const scan1 = await server.call('POST', `/api/cards/${aliceCard1}/friend`, bob.token)
    expect(scan1.status).toBe(200)
    expect((scan1.body as FriendScanResponse).status).toBe('pending')

    expect(((await server.call('GET', `/api/cards/${aliceCard1}`, bob.token)).body as CardResponse).card.friendStatus).toBe('pending')
    expect(((await server.call('GET', `/api/cards/${bobCard}`, alice.token)).body as CardResponse).card.friendStatus).toBe('none')

    const bobPending = (await server.call('GET', '/api/friends?tab=pending', bob.token)).body as FriendsResponse
    const alicePending = (await server.call('GET', '/api/friends?tab=pending', alice.token)).body as FriendsResponse
    expect(bobPending.friends).toHaveLength(1)
    expect(bobPending.friends[0]).toMatchObject({ status: 'pending', name: 'Alice' })
    expect(bobPending.friends[0]).not.toHaveProperty('acceptsInvites')
    expect(isFriendHandle(bobPending.friends[0]!.handle)).toBe(true)
    expect(JSON.stringify(bobPending)).not.toContain(alice.id)
    expect(JSON.stringify(bobPending)).not.toContain('lastSeen')
    expect(alicePending.friends).toHaveLength(0)

    // Reciprocal Add Friend: Alice presses Add Friend on Bob's card -> BOTH become mutual friends!
    const scan2 = await server.call('POST', `/api/cards/${bobCard}/friend`, alice.token)
    expect(scan2.status).toBe(200)
    expect((scan2.body as FriendScanResponse).status).toBe('friend')
    expect(((await server.call('GET', `/api/cards/${aliceCard1}`, bob.token)).body as CardResponse).card.friendStatus).toBe('friend')
    expect(((await server.call('GET', `/api/cards/${bobCard}`, alice.token)).body as CardResponse).card.friendStatus).toBe('friend')

    const bobList = (await server.call('GET', '/api/friends?tab=friend', bob.token)).body as FriendsResponse
    const aliceList = (await server.call('GET', '/api/friends?tab=friend', alice.token)).body as FriendsResponse
    expect(bobList.friends[0]!.status).toBe('friend')
    expect(aliceList.friends[0]!.status).toBe('friend')
    const bobHandleForAlice = bobList.friends[0]!.handle

    // Alice rotates her card -> friendship remains AND Bob can still challenge Alice's clone via friend handle!
    const aliceCard2 = ((await server.call('POST', '/api/card/rotate', alice.token)).body as MyCardResponse).card.cardId
    expect(aliceCard2).not.toBe(aliceCard1)
    const bobListAfterRotate = (await server.call('GET', '/api/friends?tab=friend', bob.token)).body as FriendsResponse
    expect(bobListAfterRotate.friends).toHaveLength(1)
    expect(bobListAfterRotate.friends[0]!.handle).toBe(bobHandleForAlice)

    const wsBob = await server.connect(bob.token)
    await wsBob.next('ready')
    wsBob.send({ type: 'battle.start', source: { type: 'friend', handle: bobHandleForAlice } })
    const cloneView: BattleView = (await wsBob.next('battle.state')).view
    expect(cloneView.clone).toBe(true)
    expect(cloneView.foe.name).toBe('Alice')
    wsBob.send({ type: 'battle.action', battleId: cloneView.battleId, turn: cloneView.turn, action: { type: 'forfeit' } })
    await wsBob.next('battle.end')

    // Blocking simultaneously removes mutual friendship on BOTH sides.
    expect((await server.call('POST', `/api/cards/${aliceCard2}/block`, bob.token)).status).toBe(200)
    expect(((await server.call('GET', '/api/friends?tab=friend', bob.token)).body as FriendsResponse).friends).toHaveLength(0)
    expect(((await server.call('GET', '/api/friends?tab=friend', alice.token)).body as FriendsResponse).friends).toHaveLength(0)

    // Unblock all restores card visibility, then re-adding & removing removes both sides.
    await server.call('POST', '/api/card/unblock-all', bob.token)
    await server.call('POST', `/api/cards/${aliceCard2}/friend`, bob.token)
    await server.call('POST', `/api/cards/${bobCard}/friend`, alice.token)
    const freshHandle = ((await server.call('GET', '/api/friends?tab=friend', alice.token)).body as FriendsResponse).friends[0]!.handle
    expect((await server.call('POST', `/api/friends/${freshHandle}/remove`, alice.token)).status).toBe(200)
    expect(((await server.call('GET', '/api/friends?tab=friend', alice.token)).body as FriendsResponse).friends).toHaveLength(0)
    expect(((await server.call('GET', '/api/friends?tab=friend', bob.token)).body as FriendsResponse).friends).toHaveLength(0)

    // Enforces MAX_FRIENDS (100) cap cleanly.
    const carol = await server.createPlayer('Carol', 'wood')
    const carolCard = ((await server.call('POST', '/api/card', carol.token)).body as MyCardResponse).card.cardId
    await server.edit(alice.id, (save) => {
      save.friends.list = Array.from({ length: MAX_FRIENDS }, (_, i) => ({
        handle: issueFriendHandle(),
        playerId: i.toString(16).padStart(32, '0'),
        status: 'friend' as const,
        addedAt: i + 1,
      }))
    })
    await server.call('POST', `/api/cards/${aliceCard2}/friend`, carol.token)
    const overCap = (await server.call('POST', `/api/cards/${carolCard}/friend`, alice.token)).body as FriendScanResponse
    expect(overCap.status).toBe('full')

    // Old save without `friends` field upgrades cleanly.
    const rawOld = structuredClone((await server.store.get(bob.id))!) as unknown as Record<string, unknown>
    delete rawOld.friends
    const upgraded = upgradeSave(rawOld)
    expect(upgraded.friends).toEqual({ acceptInvites: true, list: [] })
  })

  it('paginates GET /api/friends (reading only one page), enforces rate limit, and self-heals stale one-sided friend after failed remote remove', async () => {
    let getCount = 0
    let failUpdateForId: string | null = null
    const wrap = (inner: Store): Store => ({
      create: (p) => inner.create(p),
      get(id) {
        getCount += 1
        return inner.get(id)
      },
      update(id, change) {
        if (failUpdateForId && id === failUpdateForId) {
          return Promise.reject(new Error('simulated remote remove failure'))
        }
        return inner.update(id, change)
      },
      addStats: (day, delta) => inner.addStats(day, delta),
      getStats: (day) => inner.getStats(day),
      putCard: (c, p) => inner.putCard(c, p),
      getCardOwner: (c) => inner.getCardOwner(c),
      deleteCard: (c) => inner.deleteCard(c),
      addReport: (r) => inner.addReport(r),
      listReports: () => inner.listReports(),
      getEvent: (id) => inner.getEvent(id),
      putEvent: (e) => inner.putEvent(e),
      listEvents: () => inner.listEvents(),
      addEventStats: (id, d) => inner.addEventStats(id, d),
      getEventStats: (id) => inner.getEventStats(id),
      getRoute: (id) => inner.getRoute(id),
      putRoute: (r) => inner.putRoute(r),
      listRoutes: () => inner.listRoutes(),
      addRouteStats: (id, d) => inner.addRouteStats(id, d),
      getRouteStats: (id) => inner.getRouteStats(id),
      getRaid: (w) => inner.getRaid(w),
      applyRaidBatch: (w, m, e, n) => inner.applyRaidBatch(w, m, e, n),
    })

    server = await testServer({ friendListPerMinute: 4, cardLookupPerMinute: 100 }, wrap)
    const alice = await server.createPlayer('Alice', 'fire')
    const aliceCard = ((await server.call('POST', '/api/card', alice.token)).body as MyCardResponse).card.cardId

    // Create 6 mutual friends for Alice.
    const peers = []
    for (let i = 0; i < 6; i++) {
      const peer = await server.createPlayer(`Peer${i}`, 'water')
      const peerCard = ((await server.call('POST', '/api/card', peer.token)).body as MyCardResponse).card.cardId
      await server.call('POST', `/api/cards/${aliceCard}/friend`, peer.token)
      await server.call('POST', `/api/cards/${peerCard}/friend`, alice.token)
      peers.push({ ...peer, cardId: peerCard })
    }

    // Request page 0 with pageSize=2: must read ONLY viewer (auth) + 2 friend saves = 3 store.get calls, NOT all 6!
    getCount = 0
    const page0 = (await server.call('GET', '/api/friends?tab=friend&page=0&pageSize=2', alice.token)).body as FriendsResponse
    expect(page0.friends).toHaveLength(2)
    expect(page0.total).toBe(6)
    expect(page0.friendCount).toBe(6)
    expect(getCount).toBe(3)

    // Page 1 returns next 2 distinct friends.
    const page1 = (await server.call('GET', '/api/friends?tab=friend&page=1&pageSize=2', alice.token)).body as FriendsResponse
    expect(page1.friends).toHaveLength(2)
    expect(page1.friends[0]!.handle).not.toBe(page0.friends[0]!.handle)

    // Rate limiter kicks in after friendListPerMinute (4) requests.
    await server.call('GET', '/api/friends?tab=friend&page=2&pageSize=2', alice.token)
    await server.call('GET', '/api/friends?tab=pending&page=0&pageSize=2', alice.token)
    expect(await server.call('GET', '/api/friends?tab=friend&page=0&pageSize=2', alice.token)).toMatchObject({
      status: 429,
      body: { error: 'rate_limited' },
    })

    // Self-heal stale one-sided friend: Alice removes Peer0, but remote update on Peer0 fails.
    const peer0 = peers[0]!
    const aliceSaveBefore = (await server.store.get(alice.id))!
    const handleForPeer0 = aliceSaveBefore.friends.list.find((e) => e.playerId === peer0.id)!.handle
    failUpdateForId = peer0.id
    expect((await server.call('POST', `/api/friends/${handleForPeer0}/remove`, alice.token)).status).toBe(200)
    failUpdateForId = null

    // Alice no longer has Peer0, while Peer0's save is stuck with stale status='friend' for Alice.
    expect((await server.store.get(alice.id))!.friends.list.some((e) => e.playerId === peer0.id)).toBe(false)
    expect((await server.store.get(peer0.id))!.friends.list.find((e) => e.playerId === alice.id)?.status).toBe('friend')

    // Peer0 calls scanCardForFriend on Alice's card -> self-heals by downgrading Peer0 to 'pending'!
    const healed = (await server.call('POST', `/api/cards/${aliceCard}/friend`, peer0.token)).body as FriendScanResponse
    expect(healed.status).toBe('pending')
    expect((await server.store.get(peer0.id))!.friends.list.find((e) => e.playerId === alice.id)?.status).toBe('pending')

    // Then Alice presses Add Friend on Peer0's card -> cleanly restores mutual friendship!
    const restored = (await server.call('POST', `/api/cards/${peer0.cardId}/friend`, alice.token)).body as FriendScanResponse
    expect(restored.status).toBe('friend')
    expect((await server.store.get(peer0.id))!.friends.list.find((e) => e.playerId === alice.id)?.status).toBe('friend')
  })

  it('unifies unavailable invite errors, handles 60s timeout and silent skip, guards concurrent accepts and disconnects, and enforces emote cooldown', async () => {
    let clock = Date.UTC(2026, 4, 20, 8, 0, 0)
    server = await testServer({
      now: () => clock,
      friendInvitePerMinute: 6,
      friendInviteExpireMs: 140,
      emoteCooldownMs: 3_000,
    })
    const alice = await server.createPlayer('Alice', 'fire')
    const bob = await server.createPlayer('Bob', 'water')
    const carol = await server.createPlayer('Carol', 'wood')

    const aliceCard = ((await server.call('POST', '/api/card', alice.token)).body as MyCardResponse).card.cardId
    const bobCard = ((await server.call('POST', '/api/card', bob.token)).body as MyCardResponse).card.cardId
    const carolCard = ((await server.call('POST', '/api/card', carol.token)).body as MyCardResponse).card.cardId
    await server.call('POST', `/api/cards/${aliceCard}/friend`, bob.token)
    await server.call('POST', `/api/cards/${bobCard}/friend`, alice.token)
    await server.call('POST', `/api/cards/${carolCard}/friend`, bob.token)
    await server.call('POST', `/api/cards/${bobCard}/friend`, carol.token)

    const aliceHandleForBob = ((await server.call('GET', '/api/friends?tab=friend', alice.token)).body as FriendsResponse).friends[0]!.handle
    const carolHandleForBob = ((await server.call('GET', '/api/friends?tab=friend', carol.token)).body as FriendsResponse).friends[0]!.handle

    const wsAlice = await server.connect(alice.token)
    await wsAlice.next('ready')

    // Offline friend -> unified invite_unavailable (does not leak presence).
    wsAlice.send({ type: 'friend.invite', handle: aliceHandleForBob })
    expect((await wsAlice.next('error')).code).toBe('invite_unavailable')

    // Bob comes online with invites disabled -> exact same unified invite_unavailable.
    const wsBob = await server.connect(bob.token)
    await wsBob.next('ready')
    expect((await server.call('POST', '/api/friends/settings', bob.token, { acceptInvites: false })).status).toBe(200)
    wsAlice.send({ type: 'friend.invite', handle: aliceHandleForBob })
    expect((await wsAlice.next('error')).code).toBe('invite_unavailable')

    // Re-enable invites -> Bob silently skips -> inviter is NOT told "rejected", times out with invite_no_reply.
    await server.call('POST', '/api/friends/settings', bob.token, { acceptInvites: true })
    wsAlice.send({ type: 'friend.invite', handle: aliceHandleForBob })
    const waiting1 = await wsAlice.next('pvp.waiting')
    expect(waiting1.code).toMatch(/^[A-Z0-9]{5}$/)
    const invite1 = await wsBob.next('friend.invite')
    expect(invite1.fromName).toBe('Alice')
    expect(JSON.stringify(invite1)).not.toContain(alice.id)
    expect(JSON.stringify(invite1)).not.toContain(waiting1.code!)

    wsBob.send({ type: 'friend.inviteDecline', inviteId: invite1.inviteId })
    // Trying to accept after skipping fails immediately with invite_expired.
    wsBob.send({ type: 'friend.inviteAccept', inviteId: invite1.inviteId })
    expect((await wsBob.next('error')).code).toBe('invite_expired')

    // After timeout, Alice is notified with invite_no_reply and her waiting state is cancelled.
    clock += 200
    expect((await wsAlice.next('error')).code).toBe('invite_no_reply')

    // Inviter disconnects after inviting -> Bob accepting gets invite_expired!
    wsAlice.send({ type: 'friend.invite', handle: aliceHandleForBob })
    await wsAlice.next('pvp.waiting')
    const inviteDrop = await wsBob.next('friend.invite')
    wsAlice.close()
    await wsAlice.closed
    await new Promise((done) => setTimeout(done, 40))
    wsBob.send({ type: 'friend.inviteAccept', inviteId: inviteDrop.inviteId })
    expect((await wsBob.next('error')).code).toBe('invite_expired')

    // Reconnect Alice and connect Carol: BOTH invite Bob, and Bob accepts BOTH simultaneously -> only ONE battle opens!
    clock += 61_000
    const wsAlice2 = await server.connect(alice.token)
    await wsAlice2.next('ready')
    const wsCarol = await server.connect(carol.token)
    await wsCarol.next('ready')

    wsAlice2.send({ type: 'friend.invite', handle: aliceHandleForBob })
    wsCarol.send({ type: 'friend.invite', handle: carolHandleForBob })
    await Promise.all([wsAlice2.next('pvp.waiting'), wsCarol.next('pvp.waiting')])
    const invA = await wsBob.next('friend.invite')
    const invC = await wsBob.next('friend.invite')

    // Bob fires both accepts back-to-back without awaiting the first: first opens battle, second fails with busy!
    wsBob.send({ type: 'friend.inviteAccept', inviteId: invA.inviteId })
    wsBob.send({ type: 'friend.inviteAccept', inviteId: invC.inviteId })

    const wsHost = invA.fromName === 'Alice' ? wsAlice2 : wsCarol
    const [stateWinner, stateBob] = await Promise.all([wsHost.next('battle.state'), wsBob.next('battle.state')])
    const secondErr = await wsBob.next('error')
    expect(['busy', 'invite_expired']).toContain(secondErr.code)

    const battleId = stateBob.view.battleId
    expect(stateWinner.view.battleId).toBe(battleId)
    expect(stateBob.view.kind).toBe('pvp')
    expect(stateBob.view.clone).toBeUndefined()

    // Fixed emote broadcast works for both players.
    wsHost.send({ type: 'battle.emote', battleId, emote: 5 })
    const [emA, emB] = await Promise.all([wsHost.next('battle.emote'), wsBob.next('battle.emote')])
    expect(emA).toMatchObject({ battleId, side: 0, emote: 5 })
    expect(emB).toMatchObject({ battleId, side: 0, emote: 5 })

    // 3s cooldown enforced server-side.
    wsHost.send({ type: 'battle.emote', battleId, emote: 1 })
    expect((await wsHost.next('error')).code).toBe('rate_limited')

    // After 3s cooldown, emote succeeds again.
    clock += 3_000
    wsHost.send({ type: 'battle.emote', battleId, emote: 7 })
    expect(await wsBob.next('battle.emote')).toMatchObject({ battleId, side: 0, emote: 7 })

    // Invalid emote IDs or free-text extra fields are strictly rejected.
    wsBob.send({ type: 'battle.emote', battleId, emote: 99 } as never)
    expect((await wsBob.next('error')).code).toBe('bad_request')
    wsBob.send({ type: 'battle.emote', battleId, emote: 0, text: 'chat!' } as never)
    expect((await wsBob.next('error')).code).toBe('bad_request')

    // End battle cleanly.
    wsBob.send({ type: 'battle.action', battleId, turn: stateBob.view.turn, action: { type: 'forfeit' } })
    await Promise.all([wsHost.next('battle.end'), wsBob.next('battle.end')])
  })
})
