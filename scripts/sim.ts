/** Balance check for SPEC section 8. Exits non-zero when a target is missed. */
import {
  RARITIES,
  STARTERS,
  STARTER_LEVEL,
  chooseAiAction,
  createBattle,
  createRng,
  legalActions,
  randomGenome,
  randomInt,
  resolve,
  speciesOf,
  type Action,
  type BattleState,
  type Genome,
  type Rarity,
  type Rng,
} from '../shared/src/index.ts'

const GAMES = 4000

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

function genomeOf(rarity: Rarity, rng: Rng): Genome {
  for (;;) {
    const genome = randomGenome(rng)
    if (speciesOf(genome).rarity === rarity) return genome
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
  if (rate <= 0.75) failed = true
  const detail = [...byLevel].sort().map(([level, [w, n]]) => `Lv.${level} ${((100 * w) / n).toFixed(0)}%`)
  console.log(`  ${name.padEnd(5)} ${(100 * rate).toFixed(1)}%  (${detail.join(', ')})`)
}

if (failed) {
  console.error('balance target missed')
  process.exit(1)
}
