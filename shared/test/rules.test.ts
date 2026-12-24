import { describe, expect, it } from 'vitest'
import {
  ELEMENTS,
  FAMILIES_PER_ELEMENT,
  FAMILY_NAMES,
  GENOME_PREFIX,
  LANGUAGES,
  MAX_LEVEL,
  QUEST_ALL_CAPSULES,
  QUEST_ALL_COINS,
  QUEST_COINS,
  QUEST_COUNT,
  STARTERS,
  abandon,
  applyQuestProgress,
  createBattle,
  createRng,
  dailyQuests,
  dexTitleOf,
  expReward,
  expToNext,
  familyGenome,
  familyKeyOf,
  gainExp,
  legalActions,
  monsterName,
  movesOf,
  questStatuses,
  randomGenome,
  resolve,
  speciesOf,
  statsOf,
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
