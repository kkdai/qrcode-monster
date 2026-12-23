import { describe, expect, it } from 'vitest'
import {
  ELEMENTS,
  FAMILY_NAMES,
  GENOME_PREFIX,
  LANGUAGES,
  MAX_LEVEL,
  STARTERS,
  createBattle,
  createRng,
  expReward,
  expToNext,
  gainExp,
  legalActions,
  monsterName,
  movesOf,
  randomGenome,
  resolve,
  speciesOf,
  withFamily,
  statsOf,
  type Action,
  type BattleState,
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
    const hash = async (text: string) =>
      Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(GENOME_PREFIX + text))).toString('hex')
    const inGame = await Promise.all([1, 2, 3].map((i) => hash(`https://example.com/qr-code-monster/${i}`)))
    expect(inGame.map(names)).toEqual(['藤小蛇', '火苗仔', '靜電球'])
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
})
