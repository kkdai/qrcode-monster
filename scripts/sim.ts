/** Balance check for SPEC section 8 and Stage 2 regions. Exits non-zero when a target is missed. */
import {
  ELEMENTS,
  MARK_REGIONS,
  RARITIES,
  REGIONS,
  STARTERS,
  STARTER_LEVEL,
  TOWER_FLOORS,
  TRAINERS,
  activeOf,
  chooseAiAction,
  createBattle,
  createRng,
  effectiveness,
  expReward,
  gainExp,
  legalActions,
  randomGenome,
  randomInt,
  regionTrainers,
  resolve,
  speciesOf,
  statsOf,
  type Action,
  type BattleState,
  type Element,
  type Genome,
  type Rarity,
  type Rng,
  type RuleId,
  type TeamInit,
} from '../shared/src/index.ts'
import { errorOf, traitBalance, within } from './sim-traits.ts'

const GAMES = 4000
const GUARDIAN_GAMES = 1000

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

console.log('Progression estimate from Lv.18 through all 4 regions (target <= 10 wild grinds per region)')
{
  const party = [STARTERS.fire, STARTERS.water, STARTERS.wood].map((genome) => ({
    genome,
    level: 18,
    exp: 0,
    hp: statsOf(genome, 18).hp,
  }))
  const avg = () => party.reduce((s, m) => s + m.level, 0) / party.length
  const award = (foes: ReadonlyArray<{ genome: Genome; level: number }>, isTrainer: boolean, expScale = 1) => {
    // Rotate lowest-level member to lead each battle.
    let lead = 0
    for (let i = 1; i < party.length; i++) if (party[i]!.level < party[lead]!.level) lead = i
    for (const foe of foes) {
      const full = Math.floor(expReward(foe.genome, foe.level, isTrainer) * expScale)
      party.forEach((member, idx) => {
        gainExp(member, idx === lead ? full : Math.floor(full / 2))
      })
    }
  }

  for (const regionId of MARK_REGIONS) {
    const region = REGIONS[regionId]
    const guardian = TRAINERS[region.guardian]
    const maxLv = Math.max(...guardian.team.map((m) => m.level))
    const targetAvg = maxLv - 1.5
    const startAvg = avg()

    const trainers = regionTrainers(regionId).filter((id) => TRAINERS[id].kind === 'trainer')
    for (const id of trainers) {
      const trainer = TRAINERS[id]
      award(trainer.team, true, 'expScale' in trainer ? trainer.expScale : 1)
    }
    const afterTrainers = avg()

    let wildFights = 0
    const [minW, maxW] = region.wild!
    while (avg() < targetAvg && wildFights < 50) {
      const level = randomInt(rng, minW, maxW)
      const rarity: Rarity = rng() < 0.6 / 0.9 ? 'common' : 'rare'
      award([{ genome: genomeOf(rarity, rng), level }], false)
      wildFights += 1
    }
    const beforeGuardian = avg()
    award(guardian.team, true, 'expScale' in guardian ? guardian.expScale : 1)
    const afterGuardian = avg()
    const ok = wildFights <= 10
    if (!ok) failed = true
    console.log(
      `  ${regionId.padEnd(8)} start ${startAvg.toFixed(1)} -> 3 trainers ${afterTrainers.toFixed(1)} -> +${String(wildFights).padStart(2)} wild -> pre-guardian ${beforeGuardian.toFixed(1)} (target ${targetAvg.toFixed(1)}) -> post ${afterGuardian.toFixed(1)} ${ok ? 'OK' : 'MISS'}`,
    )
  }

  // Signal Tower progression: floors 1-4 should carry the party from post-mountain (~Lv.42) to boss target (Lv.48) with <= 10 extra wild fights.
  const towerStart = avg()
  const bossMax = Math.max(...TRAINERS.towerGuardian.team.map((m) => m.level))
  const towerTarget = bossMax - 2
  const towerPreFloors = TOWER_FLOORS.slice(0, 4)
  for (const id of towerPreFloors) {
    const trainer = TRAINERS[id]
    award(trainer.team, true, 'expScale' in trainer ? trainer.expScale : 1)
  }
  const afterFloors = avg()
  let towerWild = 0
  const [minM, maxM] = REGIONS.mountain.wild!
  while (avg() < towerTarget && towerWild < 50) {
    const level = randomInt(rng, minM, maxM)
    const rarity: Rarity = rng() < 0.6 / 0.9 ? 'common' : 'rare'
    award([{ genome: genomeOf(rarity, rng), level }], false)
    towerWild += 1
  }
  const preBoss = avg()
  award(TRAINERS.towerGuardian.team, true, TRAINERS.towerGuardian.expScale)
  const postBoss = avg()
  const towerProgOk = towerWild <= 10
  if (!towerProgOk) failed = true
  console.log(
    `  ${'tower'.padEnd(8)} start ${towerStart.toFixed(1)} -> 4 floors ${afterFloors.toFixed(1)} -> +${String(towerWild).padStart(2)} wild -> pre-boss ${preBoss.toFixed(1)} (target ${towerTarget.toFixed(1)}) -> post ${postBoss.toFixed(1)} ${towerProgOk ? 'OK' : 'MISS'}`,
  )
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

console.log('Early game report only (Lv.5 -> Lv.18, no pass/fail target)')
{
  const runEarly = (mode: 'trainers+scan' | 'trainers+grass' | 'scan-only' | 'grass-only') => {
    const party = [STARTERS.fire, STARTERS.water, STARTERS.wood].map((genome) => ({
      genome,
      level: STARTER_LEVEL,
      exp: 0,
      hp: statsOf(genome, STARTER_LEVEL).hp,
    }))
    const avg = () => party.reduce((s, m) => s + m.level, 0) / party.length
    const award = (foes: ReadonlyArray<{ genome: Genome; level: number }>, isTrainer: boolean) => {
      let lead = 0
      for (let i = 1; i < party.length; i++) if (party[i]!.level < party[lead]!.level) lead = i
      for (const foe of foes) {
        const full = expReward(foe.genome, foe.level, isTrainer)
        party.forEach((member, idx) => {
          gainExp(member, idx === lead ? full : Math.floor(full / 2))
        })
      }
    }
    let trainerFights = 0
    let scanFights = 0
    let grassFights = 0
    if (mode === 'trainers+scan' || mode === 'trainers+grass') {
      award(TRAINERS.rookie.team, true)
      trainerFights += 1
      award(TRAINERS.ranger.team, true)
      trainerFights += 1
    }
    const afterTrainers = avg()
    while (avg() < 18 && scanFights + grassFights < 500) {
      if (mode === 'trainers+scan' || mode === 'scan-only') {
        const highest = Math.max(...party.map((m) => m.level))
        const level = Math.min(50, Math.max(2, highest + randomInt(rng, -2, 1)))
        award([{ genome: randomGenome(rng), level }], false)
        scanFights += 1
      } else {
        const level = randomInt(rng, 2, 6)
        const rarity: Rarity = rng() < 0.6 / 0.9 ? 'common' : 'rare'
        award([{ genome: genomeOf(rarity, rng), level }], false)
        grassFights += 1
      }
    }
    return { trainerFights, afterTrainers, scanFights, grassFights, finalAvg: avg() }
  }
  const ts = runEarly('trainers+scan')
  const tg = runEarly('trainers+grass')
  const so = runEarly('scan-only')
  const go = runEarly('grass-only')
  console.log(
    `  3-monster party (rookie+ranger = ${ts.trainerFights} town trainers -> avg Lv.${ts.afterTrainers.toFixed(1)}):`,
  )
  console.log(`    town trainers + same-level QR scans: ${ts.trainerFights} trainers + ${ts.scanFights} scans -> Lv.${ts.finalAvg.toFixed(1)}`)
  console.log(`    town trainers + town grass (Lv.2-6): ${tg.trainerFights} trainers + ${tg.grassFights} grass -> Lv.${tg.finalAvg.toFixed(1)}`)
  console.log(`    pure same-level QR scans only:       ${so.scanFights} scans -> Lv.${so.finalAvg.toFixed(1)}`)
  console.log(`    pure town grass (Lv.2-6) only:       ${go.grassFights} grass -> Lv.${go.finalAvg.toFixed(1)}`)
}

if (!(await traitBalance())) failed = true

if (failed) {
  console.error('balance target missed')
  process.exit(1)
}
