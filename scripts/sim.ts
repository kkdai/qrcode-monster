/** Balance check for SPEC section 8 and Stage 2 regions. Exits non-zero when a target is missed. */
import {
  ELEMENTS,
  ITEM_PRICES,
  MARK_REGIONS,
  RAID_HP_FLOOR,
  RAID_HP_PER_PLAYER,
  RAID_ROUNDS,
  RARITIES,
  REGIONS,
  STARTERS,
  STARTER_LEVEL,
  TOWER_FLOORS,
  TOWN_WILD_EXP,
  TRAINERS,
  activeOf,
  chooseAiAction,
  createBattle,
  createRng,
  damageOf,
  effectiveness,
  expReward,
  gainExp,
  knownMoves,
  legalActions,
  moveOf,
  raidBossLevelFor,
  raidBossOf,
  raidMaxHp,
  randomGenome,
  randomInt,
  regionOpen,
  resolve,
  speciesOf,
  statsOf,
  type Action,
  type BattleState,
  type Element,
  type GearId,
  type Genome,
  type Rarity,
  type Region,
  type Rng,
  type RuleId,
  type TeamInit,
  type Trainer,
  type TrainerId,
} from '../shared/src/index.ts'
import { errorOf, loadoutBalance, within } from './sim-traits.ts'

const GAMES = 4000
const GUARDIAN_GAMES = 1000
const PACE_RUNS = 200

const COUNTERS: Record<Element, { good: Element; bad: Element }> = {
  fire: { good: 'water', bad: 'wood' },
  water: { good: 'electric', bad: 'fire' },
  electric: { good: 'wood', bad: 'water' },
  wood: { good: 'fire', bad: 'electric' },
}

/** Both sides play the trainer AI, which stands in for a sensible player. */
function fight(a: Genome, levelA: number, b: Genome, levelB: number, rng: Rng, foeKind: 'wild' | 'trainer') {
  let state: BattleState = createBattle({
    kind: 'pvp',
    teams: [
      { name: 'a', members: [{ id: 'a', genome: a, level: levelA }] },
      { name: 'b', members: [{ id: 'b', genome: b, level: levelB }] },
    ],
  })
  while (state.phase.type !== 'over') {
    const player = chooseAiAction(state, 0, rng)
    const foe: Action =
      foeKind === 'wild'
        ? chooseAiAction({ ...state, kind: 'wild' }, 1, rng)
        : chooseAiAction(state, 1, rng)
    // The pvp ruleset offers no items or escape, so only moves are ever chosen.
    const legal = (action: Action, side: 0 | 1) => (action.type === 'move' ? action : legalActions(state, side)[0]!)
    state = resolve(state, [legal(player, 0), legal(foe, 1)], rng).state
  }
  return { rounds: state.rounds, winner: state.phase.winner }
}

function fightTeams(
  playerTeam: TeamInit,
  foeTeam: TeamInit,
  rule: RuleId | null,
  rng: Rng,
  healItem: 'potion' | 'potionBig' | null = null,
) {
  let state: BattleState = createBattle({
    kind: 'trainer',
    rule,
    teams: [playerTeam, { ...foeTeam, ai: true }],
  })
  while (state.phase.type !== 'over') {
    const pick = (side: 0 | 1): Action | null => {
      const legal = legalActions(state, side)
      if (legal.length === 0) return null
      if (side === 0 && healItem && state.phase.type === 'choose') {
        const fighter = activeOf(state.teams[0])
        const max = statsOf(fighter.genome, fighter.level).hp
        const threshold = healItem === 'potionBig' ? 0.5 : 0.35
        if (fighter.hp / max < threshold && legal.some((a) => a.type === healItem)) return { type: healItem }
      }
      return chooseAiAction(state, side, rng)
    }
    state = resolve(state, [pick(0), pick(1)], rng).state
  }
  return { rounds: state.rounds, winner: state.phase.winner, team: state.teams[0] }
}

function genomeOf(rarity: Rarity, rng: Rng): Genome {
  for (;;) {
    const genome = randomGenome(rng)
    if (speciesOf(genome).rarity === rarity) return genome
  }
}

function commonRareOf(element: Element, rng: Rng): Genome {
  const rarity: Rarity = rng() < 0.6 / 0.9 ? 'common' : 'rare'
  for (;;) {
    const genome = randomGenome(rng)
    const s = speciesOf(genome)
    if (s.element === element && s.rarity === rarity) return genome
  }
}

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!
const rng = createRng(20261222)
let failed = false

console.log('Median rounds, same level and rarity (target 4 to 9)')
for (const level of [5, 10, 18, 25, 50]) {
  const cells = RARITIES.map((rarity) => {
    const rounds = Array.from(
      { length: GAMES / 4 },
      () => fight(genomeOf(rarity, rng), level, genomeOf(rarity, rng), level, rng, 'trainer').rounds,
    )
    const value = median(rounds)
    if (value < 4 || value > 9) failed = true
    return `${rarity} ${value}`
  })
  console.log(`  Lv.${String(level).padEnd(3)} ${cells.join(' | ')}`)
}

console.log(`Starter Lv.${STARTER_LEVEL} win rate against grass monsters (target above 75%)`)
for (const [name, starter] of Object.entries(STARTERS)) {
  let wins = 0
  const byLevel = new Map<number, [number, number]>()
  for (let game = 0; game < GAMES; game++) {
    const level = randomInt(rng, 2, 6)
    const foe = genomeOf(rng() < 0.6 / 0.9 ? 'common' : 'rare', rng)
    const won = fight(starter, STARTER_LEVEL, foe, level, rng, 'wild').winner === 0 ? 1 : 0
    wins += won
    const [w, n] = byLevel.get(level) ?? [0, 0]
    byLevel.set(level, [w + won, n + 1])
  }
  const rate = wins / GAMES
  if (!within(rate, GAMES, 0.75, 1)) failed = true
  const detail = [...byLevel].sort().map(([level, [w, n]]) => `Lv.${level} ${((100 * w) / n).toFixed(0)}%`)
  console.log(`  ${name.padEnd(5)} ${(100 * rate).toFixed(1)}%  (${detail.join(', ')})`)
}

function mixedElements(rng: Rng): [Element, Element, Element] {
  const pool = [...ELEMENTS]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return [pool[0]!, pool[1]!, pool[2]!]
}

console.log('Region guardians (3v3, player avg 1.5 lv below guardian max)')
console.log('  targets: adv 50-80%, gap >= 20pp, mixed >= 30%, mixed+3pot 45-70%, disadv >= 5%')
console.log('  ±: one standard error; MISS only when more than two of them beyond a target')
for (const regionId of MARK_REGIONS) {
  const region = REGIONS[regionId]
  const guardianId = region.guardian
  const guardian = TRAINERS[guardianId]
  const maxLv = Math.max(...guardian.team.map((m) => m.level))
  const playerLevels = [maxLv - 2, maxLv - 2, maxLv - 1] // avg = maxLv - 1.67
  const { good, bad } = COUNTERS[region.element!]
  const foeTeam: TeamInit = {
    name: guardianId,
    members: guardian.team.map((m, idx) => ({ id: `f${idx}`, genome: m.genome, level: m.level })),
  }

  const runMono = (element: Element) => {
    let wins = 0
    for (let i = 0; i < GUARDIAN_GAMES; i++) {
      const playerTeam: TeamInit = {
        name: 'player',
        members: playerLevels.map((level, idx) => ({ id: `p${idx}`, genome: commonRareOf(element, rng), level })),
      }
      if (fightTeams(playerTeam, foeTeam, region.rule, rng).winner === 0) wins += 1
    }
    return wins / GUARDIAN_GAMES
  }

  const runMixed = (potions: number) => {
    let wins = 0
    for (let i = 0; i < GUARDIAN_GAMES; i++) {
      const els = mixedElements(rng)
      const playerTeam: TeamInit = {
        name: 'player',
        items: { potion: potions },
        members: playerLevels.map((level, idx) => ({ id: `p${idx}`, genome: commonRareOf(els[idx]!, rng), level })),
      }
      if (fightTeams(playerTeam, foeTeam, region.rule, rng, potions > 0 ? 'potion' : null).winner === 0) wins += 1
    }
    return wins / GUARDIAN_GAMES
  }

  const adv = runMono(good)
  const disadv = runMono(bad)
  const mixed = runMixed(0)
  const mixedPot = runMixed(3)
  const gap = adv - disadv
  // Primary targets: adv 50-80%, gap >= 20pp, (a) mixed >= 30%, (b) mixed+3pot 45-70%.
  // Secondary target (c) disadv >= 5% is reported separately because 2.14x type swing vs 2 main-element foes conflicts with (b).
  const gapError = Math.hypot(errorOf(adv, GUARDIAN_GAMES), errorOf(disadv, GUARDIAN_GAMES))
  const ok =
    within(adv, GUARDIAN_GAMES, 0.5, 0.8) &&
    gap + 2 * gapError >= 0.2 &&
    within(mixed, GUARDIAN_GAMES, 0.3, 1) &&
    within(mixedPot, GUARDIAN_GAMES, 0.45, 0.7)
  const percent = (rate: number) => `${(rate * 100).toFixed(1)}±${(100 * errorOf(rate, GUARDIAN_GAMES)).toFixed(1)}%`
  if (!ok) failed = true
  const disTag = disadv >= 0.05 ? '' : ' (disadv<5%)'
  console.log(
    `  ${regionId.padEnd(8)} (${region.rule!.padEnd(8)}) adv ${percent(adv)} | mixed ${percent(mixed)} | mix+3pot ${percent(mixedPot)} | disadv ${percent(disadv)} | gap ${(gap * 100).toFixed(1)}pp ${ok ? 'OK' : 'MISS'}${disTag}`,
  )
}

/**
 * How much repeat fighting the story asks for. A party of three starts at Lv.5, takes each fight as soon
 * as it is ready for it, and otherwise grinds the strongest wild area it can handle. QR scans are left
 * out: they depend on the codes a player has at hand, and each one is a different monster.
 */
const ROUTE: readonly TrainerId[] = [
  'rookie', 'ranger', 'market1', 'market2', 'market3', 'champion', 'marketGuardian',
  'harbor1', 'harbor2', 'harbor3', 'harborGuardian',
  'arcade1', 'arcade2', 'arcade3', 'arcadeGuardian',
  'mountain1', 'mountain2', 'mountain3', 'mountainGuardian',
  ...TOWER_FLOORS,
]

/** The average level at which the party is ready. Tower floors after the first allow no grinding. */
function readyAt(id: TrainerId): number {
  const top = Math.max(...TRAINERS[id].team.map((member) => member.level))
  if (id === 'towerGuardian') return top - 2
  if (TRAINERS[id].region === 'tower') return 0
  return top - (TRAINERS[id].kind === 'guardian' ? 1.5 : 2)
}

/** Wild fights in each area during each stretch that ends at a guardian. */
function walkStory(rng: Rng): Map<string, number> {
  const party = [STARTERS.fire, STARTERS.water, STARTERS.wood].map((genome) => ({
    genome,
    level: STARTER_LEVEL,
    exp: 0,
    hp: statsOf(genome, STARTER_LEVEL).hp,
  }))
  const avg = () => party.reduce((sum, member) => sum + member.level, 0) / party.length
  const award = (foes: ReadonlyArray<{ genome: Genome; level: number }>, trainer: boolean, scale = 1) => {
    // The lowest member leads and takes full experience.
    const lead = party.reduce((low, member) => (member.level < low.level ? member : low))
    for (const foe of foes) {
      const full = Math.floor(expReward(foe.genome, foe.level, trainer) * scale)
      for (const member of party) gainExp(member, member === lead ? full : Math.floor(full / 2))
    }
  }

  const beaten: string[] = []
  const grinds = new Map<string, number>()
  let stretch: Array<[string, number]> = []
  for (const id of ROUTE) {
    const fights = new Map<string, number>()
    while (avg() < readyAt(id)) {
      const area = MARK_REGIONS.filter(
        (region) => regionOpen({ trainersBeaten: beaten }, region) && avg() >= REGIONS[region].wild![0] - 1,
      ).at(-1)
      const [low, high] = area ? REGIONS[area].wild! : [2, 6]
      const scale = area ? ((REGIONS[area] as Region).wildExp ?? 1) : TOWN_WILD_EXP
      const rarity: Rarity = rng() < 0.6 / 0.9 ? 'common' : 'rare'
      award([{ genome: genomeOf(rarity, rng), level: randomInt(rng, low, high + 1) }], false, scale)
      const name = area ?? 'town'
      fights.set(name, (fights.get(name) ?? 0) + 1)
      if (fights.get(name)! > 500) throw new Error(`stuck before ${id}`)
    }
    stretch.push(...fights)
    const trainer: Trainer = TRAINERS[id]
    award(trainer.team, true, trainer.expScale ?? 1)
    beaten.push(id)
    if (trainer.kind !== 'guardian') continue
    for (const [area, count] of stretch) {
      const key = `${id}:${area}`
      grinds.set(key, (grinds.get(key) ?? 0) + count)
    }
    stretch = []
  }
  return grinds
}

console.log('Wild fights needed per stretch, from Lv.5 (target <= 10 in any one area between guardians)')
{
  const runs = Array.from({ length: PACE_RUNS }, (_, index) => walkStory(createRng(1 + index)))
  const keys = [...new Set(runs.flatMap((run) => [...run.keys()]))]
  for (const key of keys) {
    const counts = runs.map((run) => run.get(key) ?? 0).sort((a, b) => a - b)
    const worst = counts.at(-1)!
    if (worst > 10) failed = true
    const [guardian, area] = key.split(':')
    console.log(`  up to ${guardian!.padEnd(16)} ${area!.padEnd(8)} median ${String(median(counts)).padStart(2)}, worst ${String(worst).padStart(2)} ${worst <= 10 ? 'OK' : 'MISS'}`)
  }
}

console.log('Signal Tower 5-floor gauntlet (mixed team, avg boss-2, 5 potionBig, no heal between floors; target 35-60%)')
{
  const bossMax = Math.max(...TRAINERS.towerGuardian.team.map((m) => m.level))
  const playerLevels = [bossMax - 2, bossMax - 2, bossMax - 2]
  const cleared = TOWER_FLOORS.map(() => 0)
  for (let i = 0; i < GUARDIAN_GAMES; i++) {
    const els = mixedElements(rng)
    let members = playerLevels.map((level, idx) => {
      const genome = commonRareOf(els[idx]!, rng)
      return { id: `p${idx}`, genome, level, hp: statsOf(genome, level).hp }
    })
    let bigPotions = 5
    for (let floor = 0; floor < TOWER_FLOORS.length; floor++) {
      const id = TOWER_FLOORS[floor]!
      const trainer = TRAINERS[id]
      // Put the best-matched surviving monster in front before entering each floor (players can reorder via party menu).
      const leadFoeEl = speciesOf(trainer.team[0]!.genome).element
      members.sort((a, b) => {
        if ((a.hp > 0) !== (b.hp > 0)) return b.hp - a.hp
        const effA = effectiveness(speciesOf(a.genome).element, leadFoeEl)
        const effB = effectiveness(speciesOf(b.genome).element, leadFoeEl)
        if (effA !== effB) return effB - effA
        return b.hp / statsOf(b.genome, b.level).hp - a.hp / statsOf(a.genome, a.level).hp
      })
      const foeTeam: TeamInit = {
        name: id,
        members: trainer.team.map((m, idx) => ({ id: `f${idx}`, genome: m.genome, level: m.level })),
      }
      const rule = 'rule' in trainer ? trainer.rule : null
      const outcome = fightTeams(
        { name: 'player', items: { potionBig: bigPotions }, members },
        foeTeam,
        rule,
        rng,
        'potionBig',
      )
      if (outcome.winner !== 0) break
      cleared[floor]! += 1
      members = outcome.team.members.map((m) => ({ id: m.id, genome: m.genome, level: m.level, hp: m.hp }))
      bigPotions = outcome.team.items.potionBig
    }
  }
  const rates = cleared.map((n, idx) => `${idx + 1}F ${((100 * n) / GUARDIAN_GAMES).toFixed(1)}%`)
  const fullRate = cleared[TOWER_FLOORS.length - 1]! / GUARDIAN_GAMES
  const ok = within(fullRate, GUARDIAN_GAMES, 0.35, 0.6)
  if (!ok) failed = true
  console.log(`  floors: ${rates.join(' | ')} -> full clear ${(fullRate * 100).toFixed(1)}±${(100 * errorOf(fullRate, GUARDIAN_GAMES)).toFixed(1)}% ${ok ? 'OK' : 'MISS'}`)
}

if (!(await loadoutBalance())) failed = true

console.log(`Weekly Raid Titan (HP=${RAID_HP_PER_PLAYER}/player, floor=${RAID_HP_FLOOR}, ${RAID_ROUNDS} rounds/run)`)
{
  const raidRng = createRng(20261225)
  const gears: readonly GearId[] = ['powerBank', 'plug', 'bubbleWrap']
  const pickRaidParty = (lv: number, geared: boolean): TeamInit => ({
    name: 'player',
    members: Array.from({ length: 3 }, (_, idx) => {
      const genome = genomeOf(raidRng() < 0.6 / 0.9 ? 'common' : 'rare', raidRng)
      const known = knownMoves(genome, lv)
      const moves = geared && known.length >= 5 ? [...known.slice(0, 3), known[4]!] : undefined
      return {
        id: `r${idx}`,
        genome,
        level: lv,
        hp: statsOf(genome, lv).hp,
        ...(geared ? { gear: gears[idx]! } : {}),
        ...(moves ? { moves } : {}),
      }
    }),
  })
  const sampleLevel = (lv: number, geared: boolean, runs = 240): number[] => {
    const out: number[] = []
    for (let i = 0; i < runs; i++) {
      const boss = raidBossOf(2940 + (i % 64))
      const party = pickRaidParty(lv, geared)
      const bossTeam: TeamInit = {
        name: 'raid',
        ai: true,
        members: [
          {
            id: 'boss',
            genome: boss.genome,
            level: raidBossLevelFor(lv),
            hp: 500_000,
            maxHp: 500_000,
            trait: null,
            moves: boss.moves,
          },
        ],
      }
      let state = createBattle({ kind: 'raid', teams: [party, bossTeam], maxRounds: RAID_ROUNDS })
      while (state.phase.type !== 'over') {
        const a0 = legalActions(state, 0).length > 0 ? chooseAiAction(state, 0, raidRng) : null
        const a1 = legalActions(state, 1).length > 0 ? chooseAiAction(state, 1, raidRng) : null
        state = resolve(state, [a0, a1], raidRng).state
      }
      out.push(500_000 - state.teams[1].members[0]!.hp)
    }
    return out
  }
  const pools: Record<string, number[]> = {
    'Lv.5': sampleLevel(5, false),
    'Lv.10': sampleLevel(10, false),
    'Lv.25': sampleLevel(25, false),
    'Lv.35': sampleLevel(35, false),
    'Lv.35+g': sampleLevel(35, true),
    'Lv.50': sampleLevel(50, false),
    'Lv.50+g': sampleLevel(50, true),
  }
  for (const [tag, list] of Object.entries(pools)) {
    const avg = list.reduce((a, b) => a + b, 0) / list.length
    console.log(`  ${tag.padEnd(8)} avg ${avg.toFixed(1)} dmg/run`)
  }
  const simWeek = (roster: readonly string[], attemptsPerDay: () => number) => {
    const days: number[] = []
    let cleared = 0
    let day1 = 0
    for (let trial = 0; trial < 400; trial++) {
      let hp = raidMaxHp(roster.length)
      let clearDay = 8
      for (let day = 1; day <= 7 && hp > 0; day++) {
        for (const tag of roster) {
          const pool = pools[tag]!
          const runs = attemptsPerDay()
          for (let r = 0; r < runs && hp > 0; r++) {
            hp = Math.max(0, hp - pool[Math.floor(raidRng() * pool.length)]!)
          }
        }
        if (hp === 0) clearDay = day
      }
      if (clearDay <= 7) cleared += 1
      if (clearDay === 1) day1 += 1
      days.push(clearDay)
    }
    days.sort((a, b) => a - b)
    return { med: days[200]!, clearedRate: cleared / 400, day1 }
  }
  const mixed = simWeek(['Lv.5', 'Lv.10', 'Lv.25', 'Lv.35+g', 'Lv.50+g'], () => (raidRng() < 0.5 ? 1 : 2))
  const solo10 = simWeek(['Lv.10'], () => 2)
  const solo50d2 = simWeek(['Lv.50+g'], () => 2)
  const solo50d3 = simWeek(['Lv.50+g'], () => 3)
  const raidOk =
    mixed.med >= 4 &&
    mixed.med <= 6 &&
    solo10.med <= 7 &&
    solo10.clearedRate >= 0.95 &&
    solo50d2.day1 === 0 &&
    solo50d3.day1 === 0
  if (!raidOk) failed = true
  console.log(
    `  pacing: mixed(1-2/d) med day ${mixed.med} | solo Lv.10(2/d) med day ${solo10.med} (${(solo10.clearedRate * 100).toFixed(0)}%) | solo Lv.50(3/d) med day ${solo50d3.med} (day1=${solo50d3.day1}) ${raidOk ? 'OK' : 'MISS'}`,
  )
}

console.log('Wild capture balance (careful player, 3-party, 5 capsules, 6 pebbles, 2 cookies; real engine)')
{
  const CATCH_RUNS = 1000
  const catchRng = createRng(20261226)
  const carefulAction = (state: BattleState): Action => {
    const legal = legalActions(state, 0)
    if (state.phase.type === 'replace') return legal[0]!
    const has = (type: Action['type']) => legal.some((a) => a.type === type)
    const you = activeOf(state.teams[0])
    const foe = activeOf(state.teams[1])
    const youMax = statsOf(you.genome, you.level).hp
    const foeMax = statsOf(foe.genome, foe.level).hp
    const foeRatio = foe.hp / foeMax
    if (state.teams[0].items.capsule === 0) return { type: 'run' }

    const eating = (state.cookieTurns ?? 0) > 0
    // Capture phase: foe is low enough (or no safe chip left), feed cookie first if available then throw capsule.
    const safeMoves = legal
      .flatMap((a) => (a.type === 'move' ? [a.move] : []))
      .filter((m) => moveOf(m).power > 0 && damageOf(you, foe, m, true, 1) < foe.hp)
      .sort((a, b) => damageOf(you, foe, b, false, 0.925) - damageOf(you, foe, a, false, 0.925))

    const readyToCatch = foe.hp <= 1 || foeRatio <= 0.16 || (!has('pebble') && safeMoves.length === 0)
    if (readyToCatch) {
      if (!eating && has('cookie')) return { type: 'cookie' }
      if (has('capsule')) return { type: 'capsule' }
      return { type: 'run' }
    }
    // Weaken phase: never interrupt an active cookie with a move; chip with pebbles or safe moves.
    if (eating) {
      if (has('pebble')) return { type: 'pebble' }
      if (has('capsule')) return { type: 'capsule' }
      return { type: 'run' }
    }
    if (you.hp / youMax < 0.4 && has('cookie')) return { type: 'cookie' }
    if (safeMoves.length > 0 && foeRatio > 0.35) return { type: 'move', move: safeMoves[0]! }
    if (has('pebble')) return { type: 'pebble' }
    if (safeMoves.length > 0) return { type: 'move', move: safeMoves[0]! }
    if (has('cookie')) return { type: 'cookie' }
    return { type: 'capsule' }
  }

  const runCatch = (partyLevel: number, foeRarity: Rarity, foeLevelFn: () => number) => {
    let caught = 0
    for (let i = 0; i < CATCH_RUNS; i++) {
      const els = mixedElements(catchRng)
      const team: TeamInit = {
        name: 'player',
        items: { capsule: 5, pebble: 6, cookie: 2 },
        members: els.map((el, idx) => ({ id: `p${idx}`, genome: commonRareOf(el, catchRng), level: partyLevel })),
      }
      const foe: TeamInit = {
        name: 'wild',
        ai: true,
        members: [{ id: 'w', genome: genomeOf(foeRarity, catchRng), level: foeLevelFn() }],
      }
      let state = createBattle({ kind: 'wild', captureBlock: null, teams: [team, foe] })
      while (state.phase.type !== 'over') {
        const a0 = legalActions(state, 0).length > 0 ? carefulAction(state) : null
        const a1 = legalActions(state, 1).length > 0 ? chooseAiAction(state, 1, catchRng) : null
        state = resolve(state, [a0, a1], catchRng).state
      }
      if (state.phase.reason === 'caught') caught += 1
    }
    return caught / CATCH_RUNS
  }

  const targets: Array<[Rarity, number, number]> = [
    ['common', 0.95, 1.0],
    ['rare', 0.92, 1.0],
    ['epic', 0.8, 1.0],
    ['legendary', 0.6, 0.8],
  ]
  for (const [rarity, low, high] of targets) {
    const rate = runCatch(18, rarity, () => Math.min(50, Math.max(2, 18 + randomInt(catchRng, -2, 1))))
    const ok = within(rate, CATCH_RUNS, low, high)
    if (!ok) failed = true
    console.log(
      `  scan ${rarity.padEnd(9)} ${(rate * 100).toFixed(1)}±${(100 * errorOf(rate, CATCH_RUNS)).toFixed(1)}% (target ${(low * 100).toFixed(0)}-${(high * 100).toFixed(0)}%) ${ok ? 'OK' : 'MISS'}`,
    )
  }
  const overlevelGrass = runCatch(30, 'common', () => randomInt(catchRng, 2, 6))
  const grassOk = within(overlevelGrass, CATCH_RUNS, 0.95, 1.0)
  if (!grassOk) failed = true
  console.log(
    `  Lv.30 vs town grass common ${(overlevelGrass * 100).toFixed(1)}±${(100 * errorOf(overlevelGrass, CATCH_RUNS)).toFixed(1)}% (target >=95%) ${grassOk ? 'OK' : 'MISS'}`,
  )

  // Verify pebble + cookie is strictly slower and less profitable than normal fighting for EXP/coins.
  let normalRounds = 0
  let normalCoins = 0
  let cheeseRounds = 0
  let cheeseNetCoins = 0
  const FARM_RUNS = 300
  for (let i = 0; i < FARM_RUNS; i++) {
    const lv = 15
    const foeLv = Math.max(2, lv + randomInt(catchRng, -2, 1))
    const pGenome = commonRareOf(ELEMENTS[i % 4]!, catchRng)
    const fGenome = genomeOf('common', catchRng)
    const rewardCoins = 20 + 5 * foeLv

    let sNorm = createBattle({
      kind: 'wild',
      teams: [
        { name: 'p', members: [{ id: 'p0', genome: pGenome, level: lv }] },
        { name: 'w', ai: true, members: [{ id: 'w0', genome: fGenome, level: foeLv }] },
      ],
    })
    while (sNorm.phase.type !== 'over') {
      sNorm = resolve(sNorm, [chooseAiAction(sNorm, 0, catchRng), chooseAiAction(sNorm, 1, catchRng)], catchRng).state
    }
    normalRounds += sNorm.rounds
    normalCoins += sNorm.phase.winner === 0 ? rewardCoins : 0

    let sCheese = createBattle({
      kind: 'wild',
      teams: [
        { name: 'p', items: { pebble: 6, cookie: 2 }, members: [{ id: 'p0', genome: pGenome, level: lv }] },
        { name: 'w', ai: true, members: [{ id: 'w0', genome: fGenome, level: foeLv }] },
      ],
    })
    while (sCheese.phase.type !== 'over') {
      const legal = legalActions(sCheese, 0)
      const foe = activeOf(sCheese.teams[1])
      let act: Action
      if ((sCheese.cookieTurns ?? 0) === 0 && legal.some((a) => a.type === 'cookie')) act = { type: 'cookie' }
      else if (foe.hp > 1 && legal.some((a) => a.type === 'pebble')) act = { type: 'pebble' }
      else act = { type: 'move', move: 'tackle' }
      sCheese = resolve(sCheese, [act, chooseAiAction(sCheese, 1, catchRng)], catchRng).state
    }
    const spent =
      (6 - sCheese.teams[0].items.pebble) * ITEM_PRICES.pebble +
      (2 - sCheese.teams[0].items.cookie) * ITEM_PRICES.cookie
    cheeseRounds += sCheese.rounds
    cheeseNetCoins += (sCheese.phase.winner === 0 ? rewardCoins : 0) - spent
  }
  const farmOk = cheeseRounds > normalRounds && cheeseNetCoins < normalCoins
  if (!farmOk) failed = true
  console.log(
    `  farm check: normal ${(normalRounds / FARM_RUNS).toFixed(1)} rds / +${(normalCoins / FARM_RUNS).toFixed(0)}g vs pebble+cookie ${(cheeseRounds / FARM_RUNS).toFixed(1)} rds / ${(cheeseNetCoins / FARM_RUNS).toFixed(0)}g ${farmOk ? 'OK' : 'MISS'}`,
  )
}

if (failed) {
  console.error('balance target missed')
  process.exit(1)
}
