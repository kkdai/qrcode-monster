import { describe, expect, it } from 'vitest'
import {
  ELEMENTS,
  FAMILIES_PER_ELEMENT,
  FAMILY_NAMES,
  FIRST_CATCH_MAX_LEVEL,
  GENOME_PREFIX,
  LANGUAGES,
  MAX_ENERGY,
  MAX_LEVEL,
  QUEST_ALL_CAPSULES,
  QUEST_ALL_COINS,
  QUEST_COINS,
  QUEST_COUNT,
  REGIONS,
  STARTERS,
  TOWER_FLOORS,
  TRAINERS,
  abandon,
  applyQuestProgress,
  catchBonus,
  catchChance,
  createBattle,
  createRng,
  dailyQuests,
  dexTitleOf,
  expReward,
  expToNext,
  familyGenome,
  familyKeyOf,
  gainExp,
  hasCaught,
  itemUnlocked,
  legalActions,
  marksOf,
  monsterName,
  movesOf,
  nextRuleOf,
  questStatuses,
  randomGenome,
  regionOpen,
  resolve,
  ruleCountdown,
  speciesOf,
  statsOf,
  towerFloorIndex,
  upgradeSave,
  withFamily,
  type Action,
  type BattleState,
  type PlayerSave,
} from '../src/index.ts'

const tackle: Action = { type: 'move', move: 'tackle' }
const member = (id: string, hp?: number, level = 5) => ({ id, genome: STARTERS.fire, level, ...(hp === undefined ? {} : { hp }) })
/** Never paralyzes, never crits, always rolls high. */
const steady = () => 0.99

describe('genome', () => {
  it('gives the same species, moves and names every time', () => {
    const genome = randomGenome(createRng(7))
    expect(speciesOf(genome)).toEqual(speciesOf(genome))
    expect(movesOf(genome, 20)).toEqual(movesOf(genome, 20))
    expect(monsterName(genome, 30, 'ja')).toBe(monsterName(genome, 30, 'ja'))
  })

  it('has a distinct name for every family, stage and language', () => {
    for (const element of ELEMENTS) {
      for (const language of LANGUAGES) {
        const names = FAMILY_NAMES[element].flatMap((family) => family.names.map((stage) => stage[language]))
        expect(new Set(names).size).toBe(names.length)
        expect(names.every(Boolean)).toBe(true)
      }
    }
  })

  it('keeps the family of starters and published QR codes as new families arrive', async () => {
    const names = (genome: string) => monsterName(genome, 1, 'zh-TW')
    expect(Object.values(STARTERS).map(names)).toEqual(['火苗仔', '水珠寶', '嫩芽仔'])
    expect(Object.values(STARTERS).map(familyKeyOf)).toEqual(['fire-0', 'water-0', 'wood-0'])
    const hash = async (text: string) =>
      Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(GENOME_PREFIX + text))).toString('hex')
    const inGame = await Promise.all([1, 2, 3].map((i) => hash(`https://example.com/qr-code-monster/${i}`)))
    expect(inGame.map(names)).toEqual(['藤小蛇', '火苗仔', '靜電球'])
    expect(inGame.map((g) => [familyKeyOf(g), speciesOf(g).element, speciesOf(g).rarity])).toEqual([
      ['wood-2', 'wood', 'epic'],
      ['fire-0', 'fire', 'common'],
      ['electric-0', 'electric', 'common'],
    ])
  })

  it('produces stable family keys and canonical representative genomes for all 64 families', () => {
    const keys = new Set<string>()
    for (const element of ELEMENTS) {
      for (let i = 0; i < FAMILIES_PER_ELEMENT; i++) {
        const g = familyGenome(element, i)
        expect(familyKeyOf(g)).toBe(`${element}-${i}`)
        expect(speciesOf(g).element).toBe(element)
        keys.add(familyKeyOf(g))
      }
    }
    expect(keys.size).toBe(64)
  })

  it('meets every family about equally often, and moves a genome to any of them', () => {
    const rng = createRng(11)
    const seen = new Map<string, number>()
    for (let i = 0; i < 12800; i++) {
      const name = monsterName(randomGenome(rng), 1, 'en')
      seen.set(name, (seen.get(name) ?? 0) + 1)
    }
    expect(seen.size).toBe(64)
    expect(Math.min(...seen.values())).toBeGreaterThan(140)
    expect(Math.max(...seen.values())).toBeLessThan(260)
    for (const element of ELEMENTS) {
      FAMILY_NAMES[element].forEach((family, index) => {
        expect(speciesOf(withFamily(randomGenome(rng), element, index)).names).toBe(family.names)
      })
    }
  })

  it('starts with tackle and a basic move, then learns at 6 and 14', () => {
    const genome = randomGenome(createRng(3))
    expect([5, 6, 14, 50].map((level) => movesOf(genome, level).length)).toEqual([2, 3, 4, 4])
    expect(new Set(movesOf(genome, 50)).size).toBe(4)
  })

  it('provides one common starter for each of fire, water and wood', () => {
    expect(Object.values(STARTERS).map((g) => [speciesOf(g).element, speciesOf(g).rarity])).toEqual([
      ['fire', 'common'],
      ['water', 'common'],
      ['wood', 'common'],
    ])
  })
})

describe('experience', () => {
  const fresh = (level: number) => ({ genome: STARTERS.fire, level, exp: 0, hp: statsOf(STARTERS.fire, level).hp })

  it('levels up several times at once, evolving and learning moves on the way', () => {
    const monster = fresh(9)
    const total = expToNext(9) + expToNext(10) + expToNext(11) + expToNext(12) + expToNext(13) + 3
    const growth = gainExp(monster, total)
    expect(monster).toMatchObject({ level: 14, exp: 3, hp: statsOf(STARTERS.fire, 14).hp })
    expect(growth).toMatchObject({ from: 9, to: 14, evolved: true })
    expect(growth.learned).toHaveLength(1)
    expect(growth.after.atk).toBeGreaterThan(growth.before.atk)
  })

  it('stops accumulating at the level cap', () => {
    const monster = fresh(MAX_LEVEL - 1)
    gainExp(monster, 1_000_000)
    expect(monster).toMatchObject({ level: MAX_LEVEL, exp: 0 })
    expect(gainExp(monster, 500)).toMatchObject({ exp: 0, to: MAX_LEVEL })
    expect(monster.exp).toBe(0)
  })

  it('leaves a fainted monster fainted when it levels up', () => {
    const monster = { ...fresh(5), hp: 0 }
    gainExp(monster, expToNext(5))
    expect(monster).toMatchObject({ level: 6, hp: 0 })
  })
})

describe('battle', () => {
  const wild = (mine = [member('a')], captureBlock: BattleState['captureBlock'] = null) =>
    createBattle({
      kind: 'wild',
      captureBlock,
      teams: [
        { name: 'me', members: mine, items: { potion: 1, capsule: 2 } },
        { name: 'wild', ai: true, members: [member('w')] },
      ],
    })

  it('does not modify the state it is given', () => {
    const state = wild()
    const before = structuredClone(state)
    resolve(state, [tackle, tackle], createRng(1))
    expect(state).toEqual(before)
  })

  it('refuses a move that costs more energy than the fighter has', () => {
    const state = wild()
    state.teams[0].members[0]!.energy = 0
    expect(legalActions(state, 0)).toContainEqual(tackle)
    expect(legalActions(state, 0)).not.toContainEqual({ type: 'move', move: 'flameStrike' })
    expect(() => resolve(state, [{ type: 'move', move: 'flameStrike' }, tackle], steady)).toThrow()
  })

  it('pays full experience to the fighter and half to conscious teammates', () => {
    const state = wild([member('a'), member('b'), member('c', 0)])
    state.teams[1].members[0]!.hp = 1
    const after = resolve(state, [tackle, tackle], steady).state
    const full = expReward(STARTERS.fire, 5, false)
    expect(after.phase).toEqual({ type: 'over', winner: 0, reason: 'faint' })
    expect(after.teams[0].earned).toEqual([full, Math.floor(full / 2), 0])
  })

  it('asks for a replacement after a faint and advances the turn when it arrives', () => {
    const state = wild([member('a', 1), member('b')])
    state.teams[1].members[0]!.genome = STARTERS.water
    state.teams[1].members[0]!.level = 50
    const fainted = resolve(state, [tackle, tackle], steady).state
    expect(fainted.phase).toEqual({ type: 'replace', sides: [0] })
    expect(legalActions(fainted, 0)).toEqual([{ type: 'switch', index: 1 }])
    const replaced = resolve(fainted, [{ type: 'switch', index: 1 }, null], steady).state
    expect(replaced).toMatchObject({ turn: fainted.turn + 1, phase: { type: 'choose' } })
    expect(replaced.teams[0].active).toBe(1)
  })

  it('offers no capsule when storage is full', () => {
    const state = wild([member('a')], 'storage_full')
    expect(legalActions(state, 0)).not.toContainEqual({ type: 'capsule' })
  })

  it('clears status effects when a fighter is switched out', () => {
    const state = wild([member('a'), member('b')])
    state.teams[0].members[0]!.ailment = { kind: 'burn', turns: 3 }
    const after = resolve(state, [{ type: 'switch', index: 1 }, tackle], steady).state
    expect(after.teams[0].members[0]!.ailment).toBeNull()
  })

  it('ends at the turn limit in favour of the side with more HP left', () => {
    const state = wild()
    state.rounds = 49
    state.teams[0].members[0]!.hp -= 1
    state.teams[0].members[0]!.genome = STARTERS.fire
    const after = resolve(state, [{ type: 'potion' }, tackle], steady).state
    expect(after.phase).toEqual({ type: 'over', winner: 1, reason: 'turns' })
  })

  it('counts super-effective hits on each team and keeps them through run and disconnect', () => {
    const state = createBattle({
      kind: 'wild',
      teams: [
        { name: 'me', members: [{ id: 'a', genome: STARTERS.fire, level: 15 }] },
        { name: 'wild', ai: true, members: [{ id: 'w', genome: STARTERS.wood, level: 20 }] },
      ],
    })
    const hit1 = resolve(state, [{ type: 'move', move: 'flameStrike' }, tackle], steady).state
    expect(hit1.teams[0].superHits).toBe(1)
    expect(hit1.teams[1].superHits).toBe(0)
    // Neutral tackle does not increment superHits.
    const hit2 = resolve(hit1, [tackle, tackle], steady).state
    expect(hit2.teams[0].superHits).toBe(1)
    // Running or abandoning preserves the count.
    const ran = resolve(hit2, [{ type: 'run' }, tackle], steady).state
    expect(ran.teams[0].superHits).toBe(1)
    expect(abandon(hit2, 0).teams[0].superHits).toBe(1)
  })
})

describe('upgradeSave', () => {
  it('fills missing fields, backfills families from monsters and caught scans, and is idempotent', () => {
    const fire1 = familyGenome('fire', 1)
    const water2 = familyGenome('water', 2)
    const wood3 = familyGenome('wood', 3)
    const electric4 = familyGenome('electric', 4)
    const legacy = {
      id: 'a'.repeat(32),
      tokenHash: 'hash',
      name: 'Mei',
      coins: 350,
      items: { potion: 2, capsule: 4 },
      party: ['m1'],
      monsters: {
        m1: { id: 'm1', genome: fire1, level: 15, exp: 0, hp: 50, caughtAt: 1 },
        m2: { id: 'm2', genome: water2, level: 30, exp: 0, hp: 90, caughtAt: 2 },
      },
      scans: {
        [fire1]: { caught: true, lastDay: '2026-01-01' },
        [wood3]: { caught: true, lastDay: '2026-01-01' },
        [electric4]: { caught: false, lastDay: '2026-01-01' },
      },
      daily: { day: '2026-01-01', scans: 3, pvp: 1 },
      trainersBeaten: ['rookie'],
      pvp: { wins: 2, losses: 1 },
      createdAt: 1,
    }
    const snapshot = structuredClone(legacy)
    const once = upgradeSave(legacy)
    expect(legacy).toEqual(snapshot)
    expect(once.families).toEqual({ 'fire-1': 2, 'water-2': 3, 'wood-3': 1 })
    expect(once.dexClaimed).toBe(0)
    expect(once.quests).toEqual({ day: '2026-01-01', progress: [0, 0, 0] })
    expect(once.lastSeenDay).toBe('')
    expect(once.items).toEqual({ potion: 2, potionBig: 0, tonic: 0, pebble: 5, cookie: 0, capsule: 4, capsulePlus: 0 })
    expect(once.coins).toBe(350)
    expect(upgradeSave(once)).toEqual(once)

    // Preserves a previously reached higher stage even after the monster is released.
    const released: PlayerSave = { ...once, monsters: { m1: once.monsters.m1! } }
    expect(upgradeSave(released).families['water-2']).toBe(3)
  })

  it('derives dex titles from collected family counts', () => {
    expect(dexTitleOf(7)).toBeNull()
    expect(dexTitleOf(8)?.['zh-TW']).toBe('見習收藏家')
    expect(dexTitleOf(16)?.['zh-TW']).toBe('街角觀察員')
    expect(dexTitleOf(32)?.['zh-TW']).toBe('城市圖鑑師')
    expect(dexTitleOf(48)?.['zh-TW']).toBe('定位大師')
    expect(dexTitleOf(64)?.['zh-TW']).toBe('全碼博士')
  })
})

describe('daily quests', () => {
  it('picks three distinct quests deterministically for a player and day', () => {
    const a = dailyQuests('player-1', '2026-05-01')
    const b = dailyQuests('player-1', '2026-05-01')
    expect(a).toEqual(b)
    expect(a).toHaveLength(QUEST_COUNT)
    expect(new Set(a.map((q) => q.kind)).size).toBe(QUEST_COUNT)

    const otherDays = new Set(Array.from({ length: 15 }, (_, d) => dailyQuests('player-1', `2026-05-${String(d + 1).padStart(2, '0')}`).map((q) => q.kind).join(',')))
    expect(otherDays.size).toBeGreaterThan(3)
  })

  it('tracks progress, resets on a new day, and pays each reward only once', () => {
    const day = '2026-05-01'
    const defs = dailyQuests('p1', day)
    const draft = { id: 'p1', coins: 100, items: { capsule: 5 }, quests: { day, progress: [0, 0, 0] } }

    // Complete the first quest alone.
    const r1 = applyQuestProgress(draft, { [defs[0]!.kind]: defs[0]!.target }, day)
    expect(r1).toEqual({ completed: [defs[0]!.kind], allDone: false, coins: QUEST_COINS, capsules: 0 })
    expect(draft.coins).toBe(100 + QUEST_COINS)

    // Repeating the same quest pays nothing.
    expect(applyQuestProgress(draft, { [defs[0]!.kind]: defs[0]!.target }, day)).toBeNull()
    expect(draft.coins).toBe(100 + QUEST_COINS)

    // Complete the remaining two in a single battle: pays both + all-clear bonus.
    const r2 = applyQuestProgress(
      draft,
      { [defs[1]!.kind]: defs[1]!.target, [defs[2]!.kind]: defs[2]!.target },
      day,
    )
    expect(r2).toEqual({
      completed: [defs[1]!.kind, defs[2]!.kind],
      allDone: true,
      coins: QUEST_COINS * 2 + QUEST_ALL_COINS,
      capsules: QUEST_ALL_CAPSULES,
    })
    expect(draft.coins).toBe(100 + QUEST_COINS * 3 + QUEST_ALL_COINS)
    expect(draft.items.capsule).toBe(5 + QUEST_ALL_CAPSULES)

    // Further actions on the same day pay nothing.
    expect(applyQuestProgress(draft, { [defs[1]!.kind]: 10, [defs[2]!.kind]: 10 }, day)).toBeNull()

    // On a new day, questStatuses shows 0 progress and applyQuestProgress resets cleanly.
    const nextDay = '2026-05-02'
    expect(questStatuses(draft, nextDay).every((q) => q.progress === 0 && !q.done)).toBe(true)
    const nextDefs = dailyQuests('p1', nextDay)
    const r3 = applyQuestProgress(draft, { [nextDefs[0]!.kind]: nextDefs[0]!.target }, nextDay)
    expect(r3).toEqual({ completed: [nextDefs[0]!.kind], allDone: false, coins: QUEST_COINS, capsules: 0 })
  })
})

describe('regions, guardian rules and new items', () => {
  it('unlocks regions sequentially, derives marks from trainersBeaten, and keeps tower closed', () => {
    const empty = { trainersBeaten: [] as string[] }
    expect(regionOpen(empty, 'market')).toBe(false)
    expect(marksOf(empty)).toEqual([])
    expect(itemUnlocked(empty, 'potion')).toBe(true)
    expect(itemUnlocked(empty, 'tonic')).toBe(true)
    expect(itemUnlocked(empty, 'potionBig')).toBe(false)
    expect(itemUnlocked(empty, 'capsulePlus')).toBe(false)

    const beatRookie = { trainersBeaten: ['rookie'] }
    expect(regionOpen(beatRookie, 'market')).toBe(true)
    expect(regionOpen(beatRookie, 'harbor')).toBe(false)
    expect(marksOf(beatRookie)).toEqual([])

    const beatMarket = { trainersBeaten: ['rookie', REGIONS.market.guardian] }
    expect(regionOpen(beatMarket, 'harbor')).toBe(true)
    expect(regionOpen(beatMarket, 'arcade')).toBe(false)
    expect(marksOf(beatMarket)).toEqual(['market'])
    expect(itemUnlocked(beatMarket, 'potionBig')).toBe(true)
    expect(itemUnlocked(beatMarket, 'capsulePlus')).toBe(true)

    const threeMarks = {
      trainersBeaten: [
        'rookie',
        REGIONS.market.guardian,
        REGIONS.harbor.guardian,
        REGIONS.arcade.guardian,
      ],
    }
    expect(regionOpen(threeMarks, 'mountain')).toBe(true)
    expect(regionOpen(threeMarks, 'tower')).toBe(false)

    const allFour = {
      trainersBeaten: [...threeMarks.trainersBeaten, REGIONS.mountain.guardian],
    }
    expect(marksOf(allFour)).toEqual(['market', 'harbor', 'arcade', 'mountain'])
    expect(regionOpen(allFour, 'mountain')).toBe(true)
    expect(regionOpen(allFour, 'tower')).toBe(true)
  })

  it('defines 5 tower floors with distinct elements, mixed boss, and no starter genomes', () => {
    const starterSet = new Set<string>(Object.values(STARTERS))
    expect(TOWER_FLOORS).toEqual(['tower1', 'tower2', 'tower3', 'tower4', 'towerGuardian'])
    const floorElements: string[] = []
    TOWER_FLOORS.forEach((id, idx) => {
      expect(towerFloorIndex(id)).toBe(idx)
      const trainer = TRAINERS[id]
      expect(trainer.region).toBe('tower')
      expect(trainer.team).toHaveLength(3)
      for (const member of trainer.team) {
        expect(starterSet.has(member.genome)).toBe(false)
      }
      const els = new Set(trainer.team.map((m) => speciesOf(m.genome).element))
      if (idx < 4) {
        expect(els.size).toBe(1)
        floorElements.push([...els][0]!)
      } else {
        expect(els.size).toBe(3)
        expect(trainer.kind).toBe('guardian')
        expect('rule' in trainer ? trainer.rule : null).toBe('noise')
      }
    })
    expect(new Set(floorElements).size).toBe(4)
  })

  it('noise rotates hearth -> fog -> overload every 3 rounds with accurate countdown and non-lethal hearth', () => {
    let state = createBattle({
      kind: 'trainer',
      rule: 'noise',
      teams: [
        // No traits: this is about the field rule alone.
        { name: 'me', members: [{ id: 'a', genome: STARTERS.water, level: 50, trait: null }] },
        { name: 'foe', ai: true, members: [{ id: 'b', genome: STARTERS.fire, level: 50, trait: null }] },
      ],
    })
    expect(ruleCountdown(state)).toBe(3)
    expect(nextRuleOf(state)).toBe('hearth')

    // Rounds 1 & 2: no rule event, countdown ticks 3 -> 2 -> 1.
    const r1 = resolve(state, [tackle, tackle], steady)
    expect(r1.events.some((e) => e.type === 'rule')).toBe(false)
    expect(ruleCountdown(r1.state)).toBe(2)
    expect(nextRuleOf(r1.state)).toBe('hearth')
    const r2 = resolve(r1.state, [tackle, tackle], steady)
    expect(ruleCountdown(r2.state)).toBe(1)
    expect(nextRuleOf(r2.state)).toBe('hearth')

    // Round 3: hearth triggers and leaves a 2 HP non-fire monster at 1 HP (non-lethal).
    state = r2.state
    state.teams[0].members[0]!.hp = 2
    state.teams[1].members[0]!.energy = 5
    const r3 = resolve(state, [tackle, { type: 'move', move: 'fireShield' }], steady)
    expect(r3.events.filter((e) => e.type === 'rule')).toEqual([
      { type: 'rule', rule: 'hearth', side: 0, amount: 1, hp: 1 },
    ])
    expect(r3.state.teams[0].members[0]!.hp).toBe(1)
    expect(ruleCountdown(r3.state)).toBe(3)
    expect(nextRuleOf(r3.state)).toBe('fog')

    // Advance to Round 6: fog halves only the first damaging hit.
    state = r3.state
    state.teams[0].members[0]!.hp = 200
    state.teams[1].members[0]!.hp = 200
    state.teams[1].members[0]!.buff = null
    state.rounds = 5
    expect(ruleCountdown(state)).toBe(1)
    expect(nextRuleOf(state)).toBe('fog')
    const plain = { ...structuredClone(state), rule: null as null }
    const r6 = resolve(state, [tackle, tackle], steady)
    const r6Plain = resolve(plain, [tackle, tackle], steady)
    expect(r6.events.filter((e) => e.type === 'rule')).toHaveLength(1)
    expect(r6.events.find((e) => e.type === 'rule')?.rule).toBe('fog')
    const fogHits = r6.events.filter((e) => e.type === 'damage')
    const plainHits = r6Plain.events.filter((e) => e.type === 'damage')
    expect(fogHits[0]!.amount).toBe(Math.max(1, Math.floor(plainHits[0]!.amount / 2)))
    expect(fogHits[1]!.amount).toBe(plainHits[1]!.amount)
    expect(ruleCountdown(r6.state)).toBe(3)
    expect(nextRuleOf(r6.state)).toBe('overload')

    // Advance to Round 9: overload gives +1 extra energy to both sides, then loops back to hearth.
    state = r6.state
    state.rounds = 8
    state.teams[0].members[0]!.energy = 1
    state.teams[1].members[0]!.energy = 4
    expect(ruleCountdown(state)).toBe(1)
    expect(nextRuleOf(state)).toBe('overload')
    const r9 = resolve(state, [tackle, tackle], steady)
    expect(r9.events.filter((e) => e.type === 'rule' && e.rule === 'overload')).toHaveLength(2)
    expect(r9.state.teams[0].members[0]!.energy).toBe(3)
    expect(r9.state.teams[1].members[0]!.energy).toBe(MAX_ENERGY)
    expect(ruleCountdown(r9.state)).toBe(3)
    expect(nextRuleOf(r9.state)).toBe('hearth')

    // Round 12: cycles back to hearth.
    state = r9.state
    state.rounds = 11
    state.teams[0].members[0]!.hp = 100
    const r12 = resolve(state, [tackle, { type: 'move', move: 'fireShield' }], steady)
    expect(r12.events.some((e) => e.type === 'rule' && e.rule === 'hearth' && e.side === 0)).toBe(true)
    expect(nextRuleOf(r12.state)).toBe('fog')
  })

  it('upgrades legacy and invalid towerFloor values to 0 while preserving 0..4', () => {
    const base = {
      id: 'a'.repeat(32),
      tokenHash: 'h',
      name: 'Mei',
      coins: 100,
      items: { potion: 1, capsule: 1 },
      party: ['m1'],
      monsters: { m1: { id: 'm1', genome: STARTERS.fire, level: 5, exp: 0, hp: 20, caughtAt: 0 } },
      scans: {},
      daily: { day: '2026-01-01', scans: 0, pvp: 0 },
      trainersBeaten: [],
      pvp: { wins: 0, losses: 0 },
      createdAt: 0,
    }
    expect(upgradeSave(base).towerFloor).toBe(0)
    for (const valid of [0, 1, 2, 3, 4]) {
      expect(upgradeSave({ ...base, towerFloor: valid }).towerFloor).toBe(valid)
    }
    for (const bad of [-1, 5, 99, 1.5, '2', NaN, null, undefined]) {
      expect(upgradeSave({ ...base, towerFloor: bad }).towerFloor).toBe(0)
    }
  })

  it('hearth scorches non-fire active monsters every 3rd round without fainting them', () => {
    let state = createBattle({
      kind: 'trainer',
      rule: 'hearth',
      teams: [
        { name: 'me', members: [{ id: 'a', genome: STARTERS.water, level: 20 }] },
        { name: 'foe', ai: true, members: [{ id: 'b', genome: STARTERS.fire, level: 20 }] },
      ],
    })
    expect(ruleCountdown(state)).toBe(3)
    state = resolve(state, [tackle, tackle], steady).state
    expect(ruleCountdown(state)).toBe(2)
    state = resolve(state, [tackle, tackle], steady).state
    expect(ruleCountdown(state)).toBe(1)

    // Drop water monster to 2 HP before round 3 so non-lethal floor at 1 HP is verified.
    state.teams[0].members[0]!.hp = 2
    state.teams[1].members[0]!.hp = 100
    // Both use a 0-power/non-lethal move? Let's use fireShield on fire side (or switch/potion) so water stays alive to end of round.
    state.teams[0].items.tonic = 0
    state.teams[1].members[0]!.energy = 5
    const r3 = resolve(state, [tackle, { type: 'move', move: 'fireShield' }], steady)
    expect(ruleCountdown(r3.state)).toBe(3)
    const hearthEvents = r3.events.filter((e) => e.type === 'rule' && e.rule === 'hearth')
    expect(hearthEvents).toEqual([{ type: 'rule', rule: 'hearth', side: 0, amount: 1, hp: 1 }])
    expect(r3.state.teams[0].members[0]!.hp).toBe(1)
    expect(r3.state.teams[1].members[0]!.hp).toBeGreaterThan(0)
  })

  it('fog halves only the first damaging hit of every 3rd round', () => {
    const base = createBattle({
      kind: 'trainer',
      rule: 'fog',
      teams: [
        { name: 'me', members: [{ id: 'a', genome: STARTERS.fire, level: 25 }] },
        { name: 'foe', ai: true, members: [{ id: 'b', genome: STARTERS.fire, level: 25 }] },
      ],
    })
    base.rounds = 2
    expect(ruleCountdown(base)).toBe(1)

    const plain = { ...structuredClone(base), rule: null as null }
    const fogged = resolve(base, [tackle, tackle], steady)
    const normal = resolve(plain, [tackle, tackle], steady)

    const fogDamages = fogged.events.filter((e) => e.type === 'damage')
    const plainDamages = normal.events.filter((e) => e.type === 'damage')
    expect(fogged.events.filter((e) => e.type === 'rule' && e.rule === 'fog')).toHaveLength(1)
    expect(fogDamages[0]!.amount).toBe(Math.max(1, Math.floor(plainDamages[0]!.amount / 2)))
    expect(fogDamages[1]!.amount).toBe(plainDamages[1]!.amount)
  })

  it('overload grants +1 extra energy on every 3rd round end, capped at MAX_ENERGY', () => {
    const state = createBattle({
      kind: 'trainer',
      rule: 'overload',
      teams: [
        { name: 'me', members: [{ id: 'a', genome: STARTERS.fire, level: 20 }] },
        { name: 'foe', ai: true, members: [{ id: 'b', genome: STARTERS.wood, level: 20 }] },
      ],
    })
    state.rounds = 2
    state.teams[0].members[0]!.energy = 1
    state.teams[1].members[0]!.energy = 4
    const r3 = resolve(state, [tackle, tackle], steady)
    // Normal +1 plus overload +1 => side 0: 1+2=3, side 1: min(5, 4+2)=5.
    expect(r3.state.teams[0].members[0]!.energy).toBe(3)
    expect(r3.state.teams[1].members[0]!.energy).toBe(MAX_ENERGY)
    expect(r3.events.filter((e) => e.type === 'rule' && e.rule === 'overload')).toHaveLength(2)
  })

  it('vines grants regen to any monster switching in on either side', () => {
    const state = createBattle({
      kind: 'trainer',
      rule: 'vines',
      teams: [
        { name: 'me', members: [member('a', undefined, 20), member('b', undefined, 20)] },
        { name: 'foe', ai: true, members: [member('c', 1, 20), member('d', undefined, 20)] },
      ],
    })
    expect(ruleCountdown(state)).toBeNull()
    const switched = resolve(state, [{ type: 'switch', index: 1 }, tackle], steady)
    expect(switched.state.teams[0].members[1]!.buff?.kind).toBe('regen')
    expect(switched.events).toContainEqual({ type: 'rule', rule: 'vines', side: 0 })

    // Knock out foe lead so AI auto-switches bench in and also gets regen.
    const ko = resolve(switched.state, [tackle, tackle], steady)
    expect(ko.state.teams[1].active).toBe(1)
    expect(ko.state.teams[1].members[1]!.buff?.kind).toBe('regen')
    expect(ko.events).toContainEqual({ type: 'rule', rule: 'vines', side: 1 })
  })

  it('keeps rule=null battles identical and supports potionBig, tonic, and capsulePlus', () => {
    const state = createBattle({
      kind: 'wild',
      teams: [
        {
          name: 'me',
          members: [{ id: 'a', genome: STARTERS.fire, level: 20, hp: 10 }],
          items: { potionBig: 1, tonic: 1, capsulePlus: 1 },
        },
        { name: 'wild', ai: true, members: [{ id: 'w', genome: STARTERS.water, level: 20 }] },
      ],
    })
    expect(state.rule).toBeNull()
    expect(ruleCountdown(state)).toBeNull()
    expect(nextRuleOf(state)).toBeNull()

    // Tonic illegal without ailment; potionBig & capsulePlus legal.
    expect(legalActions(state, 0)).toContainEqual({ type: 'potionBig' })
    expect(legalActions(state, 0)).toContainEqual({ type: 'capsulePlus' })
    expect(legalActions(state, 0)).not.toContainEqual({ type: 'tonic' })

    // Use potionBig: heals 80% of max HP.
    const maxHp = statsOf(STARTERS.fire, 20).hp
    const healed = resolve(state, [{ type: 'potionBig' }, { type: 'move', move: 'waterShield' }], steady)
    expect(healed.state.teams[0].items.potionBig).toBe(0)
    expect(healed.events).toContainEqual({
      type: 'heal',
      side: 0,
      amount: Math.floor(maxHp * 0.8),
      hp: 10 + Math.floor(maxHp * 0.8),
      source: 'potion',
    })

    // Add burn ailment -> tonic becomes legal and cures it.
    healed.state.teams[0].members[0]!.ailment = { kind: 'burn', turns: 3 }
    expect(legalActions(healed.state, 0)).toContainEqual({ type: 'tonic' })
    const cured = resolve(healed.state, [{ type: 'tonic' }, tackle], steady)
    expect(cured.state.teams[0].items.tonic).toBe(0)
    expect(cured.state.teams[0].members[0]!.ailment).toBeNull()
    expect(cured.events).toContainEqual({ type: 'cure', side: 0, ailment: 'burn' })

    // capsulePlus gives 1.5x catch chance, still capped at 0.95.
    const normalRate = catchChance(STARTERS.water, 100, 100, false, 1)
    const plusRate = catchChance(STARTERS.water, 100, 100, false, 1.5)
    expect(plusRate).toBeCloseTo(normalRate * 1.5, 5)
    expect(catchChance(STARTERS.water, 1, 100, true, 1.5)).toBe(0.95)

    // PvP forbids all items.
    const pvp = createBattle({
      kind: 'pvp',
      teams: [
        { name: 'a', members: [{ id: 'a', genome: STARTERS.fire, level: 25, hp: 10 }], items: { potionBig: 5, tonic: 5, capsulePlus: 5 } },
        { name: 'b', members: [{ id: 'b', genome: STARTERS.water, level: 25 }] },
      ],
    })
    pvp.teams[0].members[0]!.ailment = { kind: 'burn', turns: 2 }
    expect(legalActions(pvp, 0).filter((a) => a.type !== 'move' && a.type !== 'forfeit')).toEqual([])
  })
})

describe('first-catch helpers', () => {
  const starter = { id: 'starter', genome: STARTERS.fire, level: 5, exp: 0, hp: 30, caughtAt: 1 }

  it('derives hasCaught for a new player, evolved starter, and caught-then-released player', () => {
    expect(FIRST_CATCH_MAX_LEVEL).toBe(10)
    const starterFamily = familyKeyOf(STARTERS.fire)
    const waterFamily = familyKeyOf(STARTERS.water)
    const families = (entries: Array<[typeof starterFamily, 1 | 2 | 3]>) =>
      Object.fromEntries(entries) as Record<typeof starterFamily, 1 | 2 | 3>

    // Brand new player: 1 starter, 1 family, no scans.
    expect(hasCaught({ monsters: { starter }, families: families([[starterFamily, 1]]), scans: {} })).toBe(false)

    // Scanned a QR without catching it: still false.
    expect(
      hasCaught({
        monsters: { starter },
        families: families([[starterFamily, 1]]),
        scans: { [STARTERS.water]: { caught: false, lastDay: '2026-12-29' } },
      }),
    ).toBe(false)

    // Evolved starter (same family, stage 3): still false.
    expect(
      hasCaught({
        monsters: { starter: { ...starter, level: 25 } },
        families: families([[starterFamily, 3]]),
        scans: {},
      }),
    ).toBe(false)

    // Caught a second monster (even of the same family): true.
    expect(
      hasCaught({
        monsters: { starter, second: { ...starter, id: 'second' } },
        families: families([[starterFamily, 1]]),
        scans: {},
      }),
    ).toBe(true)

    // Caught another family (e.g. grass) and released it: families still has >1 entry -> true.
    expect(
      hasCaught({
        monsters: { starter },
        families: families([
          [starterFamily, 1],
          [waterFamily, 1],
        ]),
        scans: {},
      }),
    ).toBe(true)

    // Caught a same-family QR and released it: scans[].caught is true -> true.
    expect(
      hasCaught({
        monsters: { starter },
        families: families([[starterFamily, 1]]),
        scans: { [STARTERS.fire]: { caught: true, lastDay: '2026-12-29' } },
      }),
    ).toBe(true)
  })

  it('computes shared catchBonus multipliers consistently', () => {
    expect(catchBonus(false, false)).toBe(1)
    expect(catchBonus(true, false)).toBe(1.5)
    expect(catchBonus(false, true)).toBe(1.3)
    expect(catchBonus(true, true)).toBeCloseTo(1.95, 5)
  })
})
