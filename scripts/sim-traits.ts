/**
 * Trait and gear balance: a team with one trait, one piece of gear or both against the very same team
 * without them. Run by sim.ts, spread over worker threads.
 */
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import {
  GEARS,
  GEAR_IDS,
  TRAITS,
  TRAIT_IDS,
  chooseAiAction,
  createBattle,
  createRng,
  legalActions,
  randomGenome,
  resolve,
  type BattleState,
  type GearId,
  type TraitId,
} from '../shared/src/index.ts'

const GAMES = 4000
/** Every trait with every piece of gear is screened briefly; only the strongest few are measured properly. */
const SCREEN_GAMES = 1000
const FINALISTS = 5
const LEVELS = [25, 50] as const
/** How many of the three monsters carry the trait. One is what real parties look like. */
const HOLDERS = [1, 3] as const

interface Cell {
  trait: TraitId | null
  gear: GearId | null
  level: number
  holders: number
  games: number
}
interface Result extends Cell {
  winRate: number
  /** How many games had a holder on the field: the sample behind the trigger rate. */
  fielded: number
  /** Share of the games a holder took the field in which the trait, or else the gear, did something. */
  triggerRate: number
  rounds: number
}

export function measure({ trait, gear, level, holders, games }: Cell, seed: number): Result {
  const rng = createRng(seed)
  let score = 0
  let fielded = 0
  let triggered = 0
  const rounds: number[] = []
  for (let game = 0; game < games; game++) {
    const genomes = Array.from({ length: 3 }, () => randomGenome(rng))
    // A lone holder moves through the slots, and seats alternate, so neither order leaks into the number.
    const holds = (i: number) => holders === 3 || i === game % 3
    const holder = game % 2 ? 1 : 0
    const team = (side: 0 | 1) => ({
      name: String(side),
      members: genomes.map((genome, i) => {
        const carries = side === holder && holds(i)
        return { id: `${side}-${i}`, genome, level, trait: carries ? trait : null, ...(carries && gear ? { gear } : {}) }
      }),
    })
    let state: BattleState = createBattle({ kind: 'trainer', teams: [team(0), team(1)] })
    let appeared = holds(state.teams[holder].active)
    let fired = false
    while (state.phase.type !== 'over') {
      const pick = (side: 0 | 1) => {
        if (legalActions(state, side).length === 0) return null
        const action = chooseAiAction(state, side, rng)
        return action.type === 'forfeit' ? legalActions(state, side)[0]! : action
      }
      const step = resolve(state, [pick(0), pick(1)], rng)
      state = step.state
      appeared ||= holds(state.teams[holder].active)
      fired ||= trait !== null && step.events.some((event) => event.type === 'trait' && event.side === holder)
    }
    // Gear that acts while the battle is being built sends no event, so its own counter is read instead.
    if (trait === null) fired = state.teams[holder].members.some((member) => member.gearUses > 0)
    score += state.phase.winner === holder ? 1 : state.phase.winner === null ? 0.5 : 0
    if (appeared) fielded += 1
    if (fired) triggered += 1
    rounds.push(state.rounds)
  }
  rounds.sort((a, b) => a - b)
  return { trait, gear, level, holders, games, winRate: score / games, fielded, triggerRate: triggered / fielded, rounds: rounds[games >> 1]! }
}

/** One standard error of a share measured over `n` games. */
export const errorOf = (share: number, n: number) => Math.sqrt((share * (1 - share)) / n)
/** A target is only missed when the sample is more than two standard errors beyond it. */
export const within = (share: number, n: number, low: number, high: number) =>
  share + 2 * errorOf(share, n) >= low && share - 2 * errorOf(share, n) <= high

async function measureAll(cells: Cell[], firstSeed: number): Promise<Result[]> {
  const results: Result[] = []
  const queue = cells.map((cell, index) => ({ cell, index, seed: firstSeed + index }))
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const worker = new Worker(new URL(import.meta.url), { workerData: job })
        results[job.index] = await new Promise<Result>((done, fail) => {
          worker.once('message', done)
          worker.once('error', fail)
        })
      }
    }),
  )
  return results
}

const percent = (share: number, n: number) => `${(100 * share).toFixed(1)}±${(100 * errorOf(share, n)).toFixed(1)}%`

/** One line per id: a lone holder and three holders at each level. */
function table(results: Result[], ids: ReadonlyArray<{ id: string; name: string }>, of: (r: Result) => string | null) {
  let ok = true
  for (const { id, name } of ids) {
    const text = results
      .filter((r) => of(r) === id)
      .map((r) => {
        const hit =
          r.holders === 1
            ? within(r.winRate, r.games, 0.45, 0.55) && within(r.triggerRate, r.fielded, 0.08, 1)
            : within(r.winRate, r.games, 0, 0.65)
        if (!hit) ok = false
        return `Lv${r.level} x${r.holders} ${percent(r.winRate, r.games)} t${(100 * r.triggerRate).toFixed(0)}±${(100 * errorOf(r.triggerRate, r.fielded)).toFixed(1)}% r${r.rounds}${hit ? '' : ' MISS'}`
      })
    console.log(`  ${id.padEnd(11)} ${name.padEnd(6, '　')} ${text.join(' | ')}`)
  }
  return ok
}

/** Prints the tables and returns false when a target is missed. */
export async function loadoutBalance(): Promise<boolean> {
  const cells = (trait: TraitId | null, gear: GearId | null): Cell[] =>
    LEVELS.flatMap((level) => HOLDERS.map((holders) => ({ trait, gear, level, holders, games: GAMES })))
  const singles = await measureAll(
    [...TRAIT_IDS.flatMap((trait) => cells(trait, null)), ...GEAR_IDS.flatMap((gear) => cells(null, gear))],
    1000,
  )
  const screen = await measureAll(
    TRAIT_IDS.flatMap((trait) => GEAR_IDS.map((gear) => ({ trait, gear, level: LEVELS[0], holders: 1, games: SCREEN_GAMES }))),
    5000,
  )
  const finalists = [...screen].sort((a, b) => b.winRate - a.winRate).slice(0, FINALISTS)
  const combos = await measureAll(
    finalists.flatMap(({ trait, gear }) => LEVELS.map((level) => ({ trait, gear, level, holders: 1, games: GAMES }))),
    9000,
  )

  console.log(`Traits in 3v3, against the same team without (${GAMES} games each)`)
  console.log('  targets: one holder 45-55% wins and fires in >= 8% of games it is fielded; three holders <= 65%')
  console.log('  ±: one standard error; MISS only when more than two of them beyond a target')
  const traitsOk = table(singles, TRAIT_IDS.map((id) => ({ id, name: TRAITS[id].name['zh-TW'] })), (r) => r.trait)
  console.log(`Gear in 3v3, against the same team without (${GAMES} games each, same targets)`)
  const gearOk = table(singles, GEAR_IDS.map((id) => ({ id, name: GEARS[id].name['zh-TW'] })), (r) => r.gear)

  console.log(`Strongest trait + gear on one holder (${screen.length} screened at ${SCREEN_GAMES} games; target <= 60%)`)
  let combosOk = true
  for (const r of combos) {
    const hit = within(r.winRate, r.games, 0, 0.6)
    if (!hit) combosOk = false
    console.log(`  ${r.trait} + ${r.gear} Lv${r.level} ${percent(r.winRate, r.games)} r${r.rounds}${hit ? '' : ' MISS'}`)
  }
  return traitsOk && gearOk && combosOk
}

if (!isMainThread && (workerData as { cell?: Cell }).cell) parentPort!.postMessage(measure((workerData as { cell: Cell }).cell, (workerData as { seed: number }).seed))
