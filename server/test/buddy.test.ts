import { describe, expect, it } from 'vitest'
import {
  MAX_LEVEL,
  STARTERS,
  createBattle,
  expToNext,
  statsOf,
  type BattleState,
  type BattleView,
  type PlayerSave,
} from '../../shared/src/index.ts'
import { planEncounter, settleEncounter } from '../src/encounters.ts'
import type { Store } from '../src/store/types.ts'
import { testServer } from './helpers.ts'

const ts = (iso: string) => Date.parse(iso)

function makeWildWinState(player: PlayerSave, partyIds: string[], faintedIndices: number[] = [], earned?: number[]): BattleState {
  const members = partyIds.map((id) => {
    const m = player.monsters[id]!
    return { id, genome: m.genome, level: m.level, hp: Math.max(1, m.hp) }
  })
  const state = createBattle({
    kind: 'wild',
    teams: [
      { name: player.name, items: player.items, members },
      { name: 'wild', ai: true, members: [{ id: 'wild', genome: STARTERS.water, level: 5 }] },
    ],
  })
  for (const idx of faintedIndices) state.teams[0].members[idx]!.hp = 0
  if (earned) state.teams[0].earned = earned
  state.teams[1].members[0]!.hp = 0
  state.phase = { type: 'over', winner: 0, reason: 'faint' }
  return state
}

describe('buddy, origin, and bond APIs', () => {
  it('initializes new players with starter as buddy, validates buddy/origin/bond, and blocks during battle', async () => {
    let clock = ts('2026-12-28T10:00:00+08:00')
    const srv = await testServer({ now: () => clock })
    try {
      const { token, id, player } = await srv.createPlayer('Mei', 'fire')
      const starterId = player.party[0]!
      expect(player.buddy).toBe(starterId)

      // Add a second monster in storage (not in party)
      const secondId = 'm-second'
      await srv.edit(id, (save) => {
        save.monsters[secondId] = {
          id: secondId,
          genome: STARTERS.water,
          level: 5,
          exp: 0,
          hp: statsOf(STARTERS.water, 5).hp,
          caughtAt: clock,
        }
      })

      // Set buddy to storage monster, null, and validate bad inputs
      const set2 = await srv.call('POST', '/api/buddy', token, { id: secondId })
      expect(set2.status).toBe(200)
      expect(set2.body.player.buddy).toBe(secondId)

      // Buddy in storage cannot be released (single or batch)
      const relSingle = await srv.call('POST', `/api/monsters/${secondId}/release`, token)
      expect(relSingle.status).toBe(400)
      expect(relSingle.body.error).toBe('is_buddy')

      const relBatch = await srv.call('POST', '/api/monsters/release', token, { ids: [secondId] })
      expect(relBatch.status).toBe(400)
      expect(relBatch.body.error).toBe('is_buddy')

      // Validation errors on /api/buddy
      expect((await srv.call('POST', '/api/buddy', token, { id: '' })).status).toBe(400)
      expect((await srv.call('POST', '/api/buddy', token, { id: 123 })).status).toBe(400)
      expect((await srv.call('POST', '/api/buddy', token, { id: 'non-existent' })).status).toBe(404)

      // Bond only allowed on current buddy
      const wrongBuddy = await srv.call('POST', `/api/monsters/${starterId}/bond`, token, { kind: 'pet' })
      expect(wrongBuddy.status).toBe(400)
      expect(wrongBuddy.body.error).toBe('bad_request')

      expect((await srv.call('POST', `/api/monsters/${secondId}/bond`, token, { kind: 'win' })).status).toBe(400)
      expect((await srv.call('POST', `/api/monsters/missing/bond`, token, { kind: 'pet' })).status).toBe(404)

      // Pet 4 times (3x +1, 4th +0) and snack 2 times (1x +3, 2nd +0)
      for (let i = 0; i < 4; i++) {
        const res = await srv.call('POST', `/api/monsters/${secondId}/bond`, token, { kind: 'pet' })
        expect(res.status).toBe(200)
      }
      for (let i = 0; i < 2; i++) {
        const res = await srv.call('POST', `/api/monsters/${secondId}/bond`, token, { kind: 'snack' })
        expect(res.status).toBe(200)
      }
      const afterDay1 = (await srv.call('GET', '/api/me', token)).body.player.monsters[secondId]
      expect(afterDay1.bond).toEqual({ points: 6, day: '2026-12-28', pets: 3, snack: true, wins: 0 })

      // Advance past Taipei midnight: 3 pets (+3) + 1 snack (+3) -> 12 points, heart level 2 memory!
      clock = ts('2026-12-29T00:05:00+08:00')
      await srv.call('POST', `/api/monsters/${secondId}/bond`, token, { kind: 'snack' })
      const hitHeart2 = await srv.call('POST', `/api/monsters/${secondId}/bond`, token, { kind: 'pet' })
      expect(hitHeart2.status).toBe(200)
      expect(hitHeart2.body.player.monsters[secondId].bond).toEqual({
        points: 10,
        day: '2026-12-29',
        pets: 1,
        snack: true,
        wins: 0,
      })
      expect(hitHeart2.body.player.monsters[secondId].memories).toEqual([
        { kind: 'heart', level: 2, at: clock },
      ])

      // Origin set, trim, 20 emoji code points, clear, and reject bad inputs
      const twentyEmoji = '🌸'.repeat(20)
      const setEmoji = await srv.call('POST', `/api/monsters/${starterId}/origin`, token, { origin: `  ${twentyEmoji}  ` })
      expect(setEmoji.status).toBe(200)
      expect(setEmoji.body.player.monsters[starterId].origin).toBe(twentyEmoji)

      expect((await srv.call('POST', `/api/monsters/${starterId}/origin`, token, { origin: '🌸'.repeat(21) })).status).toBe(400)
      expect((await srv.call('POST', `/api/monsters/${starterId}/origin`, token, { origin: '   ' })).status).toBe(400)
      expect((await srv.call('POST', `/api/monsters/${starterId}/origin`, token, { origin: 'line1\nline2' })).status).toBe(400)
      expect((await srv.call('POST', `/api/monsters/${starterId}/origin`, token, { origin: 'bad\u0000char' })).status).toBe(400)
      expect((await srv.call('POST', `/api/monsters/${starterId}/origin`, token, { origin: 42 })).status).toBe(400)
      expect((await srv.call('POST', `/api/monsters/missing/origin`, token, { origin: 'ok' })).status).toBe(404)

      const cleared = await srv.call('POST', `/api/monsters/${starterId}/origin`, token, { origin: '' })
      expect(cleared.status).toBe(200)
      expect(cleared.body.player.monsters[starterId].origin).toBeUndefined()

      // Clear buddy to null -> bond now rejected, and releasing secondId succeeds
      const rested = await srv.call('POST', '/api/buddy', token, { id: null })
      expect(rested.status).toBe(200)
      expect(rested.body.player.buddy).toBeNull()
      expect((await srv.call('POST', `/api/monsters/${secondId}/bond`, token, { kind: 'pet' })).status).toBe(400)

      // Start a battle -> all 3 endpoints return 409 in_battle
      const ws = await srv.connect(token)
      await ws.next('ready')
      ws.send({ type: 'battle.start', source: { type: 'grass' } })
      const battleState = await ws.next('battle.state')
      expect((await srv.call('POST', '/api/buddy', token, { id: starterId })).status).toBe(409)
      expect((await srv.call('POST', `/api/monsters/${starterId}/origin`, token, { origin: '車站' })).status).toBe(409)
      expect((await srv.call('POST', `/api/monsters/${starterId}/bond`, token, { kind: 'pet' })).status).toBe(409)

      // Run from battle, then release secondId now that it is no longer buddy
      ws.send({ type: 'battle.action', battleId: battleState.view.battleId, turn: battleState.view.turn, action: { type: 'run' } })
      await ws.next('battle.end')
      const released = await srv.call('POST', `/api/monsters/${secondId}/release`, token)
      expect(released.status).toBe(200)
    } finally {
      await srv.stop()
    }
  })
})

describe('settleEncounter bond and memories', () => {
  it('awards win bond only to surviving party members, records evolved/maxed/guardian/heart, and skips caught/whiteout', async () => {
    const now = ts('2026-12-28T15:00:00+08:00')
    const srv = await testServer({ now: () => now })
    try {
      const { id, player } = await srv.createPlayer('Lin', 'fire')
      const m1 = player.party[0]!
      const m2 = 'm-fainted'
      const m3 = 'm-already-max'
      await srv.edit(id, (save) => {
        save.trainersBeaten = ['rookie']
        // m1 is Lv.9 with 9 bond points -> 1 win hits heart 2 AND enough EXP evolves to stage 2
        save.monsters[m1]!.level = 9
        save.monsters[m1]!.hp = statsOf(STARTERS.fire, 9).hp
        save.monsters[m1]!.bond = { points: 9, day: '2026-12-28', pets: 0, snack: false, wins: 0 }

        // m2 is Lv.49 -> will faint, so no win bond, but earns EXP to Lv.50 (maxed) and gets guardian firstClear!
        save.monsters[m2] = {
          id: m2,
          genome: STARTERS.water,
          level: MAX_LEVEL - 1,
          exp: 0,
          hp: statsOf(STARTERS.water, MAX_LEVEL - 1).hp,
          caughtAt: now - 10_000,
        }
        // m3 is already Lv.50 -> must NOT fabricate a maxed memory
        save.monsters[m3] = {
          id: m3,
          genome: STARTERS.wood,
          level: MAX_LEVEL,
          exp: 0,
          hp: statsOf(STARTERS.wood, MAX_LEVEL).hp,
          caughtAt: now - 20_000,
        }
        save.party = [m1, m2, m3]
      })

      const save = (await srv.store.get(id))!
      const encounter = planEncounter(save, { type: 'trainer', id: 'marketGuardian' }, now, () => 0.5)
      const state = makeWildWinState(save, [m1, m2, m3], [1], [expToNext(9), expToNext(MAX_LEVEL - 1), 100])
      // Override foe to match guardian encounter
      state.kind = 'trainer'
      state.teams[1].name = 'marketGuardian'

      const draft = structuredClone(save)
      const rewards = settleEncounter(draft, encounter, state, now, 'unused')
      expect(rewards.firstClear).toBe(true)

      // m1 survived: +1 win bond -> 10 pts -> heart 2; evolved to stage 2; guardian firstClear
      expect(draft.monsters[m1]!.bond).toEqual({ points: 10, day: '2026-12-28', pets: 0, snack: false, wins: 1 })
      expect(draft.monsters[m1]!.memories).toEqual([
        { kind: 'evolved', stage: 2, at: now },
        { kind: 'heart', level: 2, at: now },
        { kind: 'guardian', trainer: 'marketGuardian', at: now },
      ])

      // m2 fainted: NO win bond, YES maxed (49->50), YES guardian firstClear (whole party!)
      expect(draft.monsters[m2]!.bond).toBeUndefined()
      expect(draft.monsters[m2]!.memories).toEqual([
        { kind: 'maxed', at: now },
        { kind: 'guardian', trainer: 'marketGuardian', at: now },
      ])

      // m3 already Lv.50 & survived: +1 win bond, NO fabricated maxed memory, YES guardian firstClear
      expect(draft.monsters[m3]!.bond).toEqual({ points: 1, day: '2026-12-28', pets: 0, snack: false, wins: 1 })
      expect(draft.monsters[m3]!.memories).toEqual([{ kind: 'guardian', trainer: 'marketGuardian', at: now }])

      // Guardian rematch with a fresh monster: firstClear is false -> NO guardian memory
      const m4 = 'm-rematch'
      draft.monsters[m4] = {
        id: m4,
        genome: STARTERS.water,
        level: 20,
        exp: 0,
        hp: statsOf(STARTERS.water, 20).hp,
        caughtAt: now,
      }
      draft.party = [m4]
      const rematchEnc = planEncounter(draft, { type: 'trainer', id: 'marketGuardian' }, now, () => 0.5)
      const rematchState = makeWildWinState(draft, [m4], [], [0])
      rematchState.kind = 'trainer'
      const rematchRewards = settleEncounter(draft, rematchEnc, rematchState, now + 1000, 'unused')
      expect(rematchRewards.firstClear).toBe(false)
      expect(draft.monsters[m4]!.bond).toEqual({ points: 1, day: '2026-12-28', pets: 0, snack: false, wins: 1 })
      expect(draft.monsters[m4]!.memories).toBeUndefined()

      // Non-guardian trainer (champion) firstClear: NO guardian memory
      const champEnc = planEncounter(draft, { type: 'trainer', id: 'champion' }, now, () => 0.5)
      const champState = makeWildWinState(draft, [m4], [], [0])
      champState.kind = 'trainer'
      const champRewards = settleEncounter(draft, champEnc, champState, now + 2000, 'unused')
      expect(champRewards.firstClear).toBe(true)
      expect(draft.monsters[m4]!.memories).toBeUndefined()

      // Caught does NOT add win bond
      const caughtEnc = planEncounter(draft, { type: 'grass' }, now, () => 0.5)
      const caughtState = makeWildWinState(draft, [m4], [], [0])
      caughtState.phase = { type: 'over', winner: 0, reason: 'caught' }
      const beforeCaughtPoints = draft.monsters[m4]!.bond!.points
      settleEncounter(draft, caughtEnc, caughtState, now + 3000, 'm-caught')
      expect(draft.monsters[m4]!.bond!.points).toBe(beforeCaughtPoints)
      expect(draft.monsters['m-caught']!.bond).toBeUndefined()
      expect(draft.monsters['m-caught']!.memories).toBeUndefined()

      // Whiteout does NOT add win bond
      const whiteoutState = makeWildWinState(draft, [m4], [0], [0])
      whiteoutState.phase = { type: 'over', winner: 1, reason: 'faint' }
      settleEncounter(draft, caughtEnc, whiteoutState, now + 4000, 'unused')
      expect(draft.monsters[m4]!.bond!.points).toBe(beforeCaughtPoints)
    } finally {
      await srv.stop()
    }
  })

  it('is idempotent when store.update retries during battle settlement', async () => {
    const now = ts('2026-12-28T16:00:00+08:00')
    let injectedRetry = false
    const srv = await testServer(
      { now: () => now },
      (baseStore): Store =>
        new Proxy(baseStore, {
          get(target, prop, receiver) {
            if (prop === 'update') {
              return async (id: string, change: (draft: PlayerSave) => unknown) =>
                target.update(id, (draft) => {
                  // Simulate a Firestore transaction retry on the settlement write: invoke `change` twice on fresh drafts
                  if (!injectedRetry && draft.party.length === 1 && draft.monsters[draft.party[0]!]!.level === 50) {
                    injectedRetry = true
                    const discarded = structuredClone(draft)
                    change(discarded)
                  }
                  return change(draft)
                })
            }
            const value = Reflect.get(target, prop, receiver)
            return typeof value === 'function' ? value.bind(target) : value
          },
        }),
    )
    try {
      const { token, id, player } = await srv.createPlayer('RetryTest', 'fire')
      const starterId = player.party[0]!
      await srv.edit(id, (save) => {
        save.monsters[starterId]!.level = 50
        save.monsters[starterId]!.hp = statsOf(STARTERS.fire, 50).hp
      })

      const ws = await srv.connect(token)
      await ws.next('ready')
      ws.send({ type: 'battle.start', source: { type: 'grass' } })
      let view: BattleView = (await ws.next('battle.state')).view
      while (view.phase !== 'over') {
        const move = view.actions.find((a) => a.type === 'move' && a.move === 'tackle') ?? view.actions.find((a) => a.type === 'move')!
        ws.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: move })
        view = (await ws.next('battle.turn')).view
      }
      const end = await ws.next('battle.end')
      expect(end.result).toBe('win')
      expect(injectedRetry).toBe(true)
      // Despite transaction retry, bond gained +1 exactly once
      expect(end.player.monsters[starterId]!.bond).toEqual({
        points: 1,
        day: '2026-12-28',
        pets: 0,
        snack: false,
        wins: 1,
      })
    } finally {
      await srv.stop()
    }
  })
})

describe('non-PvE battles and origin privacy', () => {
  it('never adds bond in PvP, clone, or raid battles, and never leaks origin/bond/memories to opponents or public cards', async () => {
    const now = ts('2026-12-28T18:00:00+08:00')
    const srv = await testServer({ now: () => now })
    try {
      const alice = await srv.createPlayer('Alice', 'fire')
      const bruno = await srv.createPlayer('Bruno', 'water')
      const aliceMon = alice.player.party[0]!
      const brunoMon = bruno.player.party[0]!
      const secretOrigin = '私密咖啡廳7788'

      // Give Alice a private origin, bond points, and memories
      expect(
        (await srv.call('POST', `/api/monsters/${aliceMon}/origin`, alice.token, { origin: secretOrigin })).status,
      ).toBe(200)
      await srv.edit(alice.id, (save) => {
        save.monsters[aliceMon]!.bond = { points: 40, day: '2026-12-28', pets: 1, snack: false, wins: 0 }
        save.monsters[aliceMon]!.memories = [{ kind: 'heart', level: 3, at: now }]
      })

      // 1. Public card check
      const cardRes = await srv.call('POST', '/api/card', alice.token)
      const cardId = cardRes.body.card.cardId as string
      const viewedCard = await srv.call('GET', `/api/cards/${cardId}`, bruno.token)
      expect(viewedCard.status).toBe(200)
      const cardJson = JSON.stringify(viewedCard.body)
      expect(cardJson).not.toContain(secretOrigin)
      expect(cardJson).not.toContain('"origin"')
      expect(cardJson).not.toContain('"bond"')
      expect(cardJson).not.toContain('"memories"')
      expect(cardJson).not.toContain('"buddy"')

      // 2. Friends list check
      const brunoCardId = (await srv.call('POST', '/api/card', bruno.token)).body.card.cardId as string
      await srv.call('POST', `/api/cards/${cardId}/friend`, bruno.token)
      await srv.call('POST', `/api/cards/${brunoCardId}/friend`, alice.token)
      const friendsList = await srv.call('GET', '/api/friends?tab=friend', bruno.token)
      expect(friendsList.status).toBe(200)
      const friendsJson = JSON.stringify(friendsList.body)
      expect(friendsJson).not.toContain(secretOrigin)
      expect(friendsJson).not.toContain('"origin"')
      expect(friendsJson).not.toContain('"bond"')
      expect(friendsJson).not.toContain('"memories"')

      // 3. Live PvP check: neither opponent's battle view nor own battle view leaks origin/bond/memories, and PvP does not add bond
      const wsA = await srv.connect(alice.token)
      const wsB = await srv.connect(bruno.token)
      await wsA.next('ready')
      await wsB.next('ready')

      wsA.send({ type: 'pvp.create' })
      const waiting = await wsA.next('pvp.waiting')
      wsB.send({ type: 'pvp.join', code: waiting.code! })
      const stateA = await wsA.next('battle.state')
      const stateB = await wsB.next('battle.state')

      for (const view of [stateA.view, stateB.view]) {
        const serialized = JSON.stringify(view)
        expect(serialized).not.toContain(secretOrigin)
        expect(serialized).not.toContain('"origin"')
        expect(serialized).not.toContain('"bond"')
        expect(serialized).not.toContain('"memories"')
        expect(serialized).not.toContain('"buddy"')
      }

      // Bruno forfeits -> Alice wins PvP -> Alice's bond stays 40 (no PvP bond gain)
      wsB.send({ type: 'battle.action', battleId: stateB.view.battleId, turn: stateB.view.turn, action: { type: 'forfeit' } })
      const endA = await wsA.next('battle.end')
      const endB = await wsB.next('battle.end')
      expect(endA.result).toBe('win')
      expect(endA.player.monsters[aliceMon]!.bond!.points).toBe(40)
      expect(endA.player.monsters[aliceMon]!.bond!.wins).toBe(0)
      expect(JSON.stringify(endB)).not.toContain(secretOrigin)

      // 4. Card clone battle: Bruno fights Alice's clone -> view has no origin, Bruno's bond does not increase
      wsB.send({ type: 'battle.start', source: { type: 'card', cardId } })
      const cloneState = await wsB.next('battle.state')
      expect(JSON.stringify(cloneState.view)).not.toContain(secretOrigin)
      expect(JSON.stringify(cloneState.view)).not.toContain('"origin"')
      wsB.send({ type: 'battle.action', battleId: cloneState.view.battleId, turn: cloneState.view.turn, action: { type: 'forfeit' } })
      const cloneEnd = await wsB.next('battle.end')
      expect(cloneEnd.player.monsters[brunoMon]!.bond).toBeUndefined()

      // 5. Raid battle: Bruno fights weekly raid -> view has no origin/bond/memories, Bruno's bond does not increase
      wsB.send({ type: 'battle.start', source: { type: 'raid' } })
      const raidState = await wsB.next('battle.state')
      expect(JSON.stringify(raidState.view)).not.toContain('"bond"')
      expect(JSON.stringify(raidState.view)).not.toContain('"memories"')
      wsB.send({ type: 'battle.action', battleId: raidState.view.battleId, turn: raidState.view.turn, action: { type: 'forfeit' } })
      const raidEnd = await wsB.next('battle.end')
      expect(raidEnd.player.monsters[brunoMon]!.bond).toBeUndefined()
    } finally {
      await srv.stop()
    }
  })
})
