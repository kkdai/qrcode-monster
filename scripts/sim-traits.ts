/**
 * Trait balance: a team with one trait against the very same team without it. Run by sim.ts, spread
 * over worker threads.
 */
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import {
  TRAITS,
  TRAIT_IDS,
  chooseAiAction,
  createBattle,
  createRng,
  legalActions,
  randomGenome,
  resolve,
  type BattleState,
  type TraitId,
} from '../shared/src/index.ts'

const GAMES = 4000
const LEVELS = [25, 50] as const
/** How many of the three monsters carry the trait. One is what real parties look like. */
const HOLDERS = [1, 3] as const

interface Cell {
  trait: TraitId
  level: number
  holders: number
}
interface Result extends Cell {
  winRate: number
  /** How many games had a holder on the field: the sample behind the trigger rate. */
  fielded: number
  /** Share of the games a holder took the field in which the trait fired. */
  triggerRate: number
  rounds: number
}

export function measure({ trait, level, holders }: Cell, seed: number, games = GAMES): Result {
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
      members: genomes.map((genome, i) => ({ id: `${side}-${i}`, genome, level, trait: side === holder && holds(i) ? trait : null })),
    })
    let state: BattleState = createBattle({ kind: 'pvp', teams: [team(0), team(1)] })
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
      fired ||= step.events.some((event) => event.type === 'trait' && event.side === holder)
    }
    score += state.phase.winner === holder ? 1 : state.phase.winner === null ? 0.5 : 0
    if (appeared) fielded += 1
    if (fired) triggered += 1
    rounds.push(state.rounds)
  }
  rounds.sort((a, b) => a - b)
  return { trait, level, holders, winRate: score / games, fielded, triggerRate: triggered / fielded, rounds: rounds[games >> 1]! }
}

/** One standard error of a share measured over `n` games. */
export const errorOf = (share: number, n: number) => Math.sqrt((share * (1 - share)) / n)
/** A target is only missed when the sample is more than two standard errors beyond it. */
export const within = (share: number, n: number, low: number, high: number) =>
  share + 2 * errorOf(share, n) >= low && share - 2 * errorOf(share, n) <= high

/** Prints the table and returns false when a target is missed. */
export async function traitBalance(): Promise<boolean> {
  const cells = TRAIT_IDS.flatMap((trait) => LEVELS.flatMap((level) => HOLDERS.map((holders) => ({ trait, level, holders }))))
  const results: Result[] = []
  const queue = cells.map((cell, index) => ({ cell, seed: 1000 + index }))
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const worker = new Worker(new URL(import.meta.url), { workerData: job })
        results.push(
          await new Promise<Result>((done, fail) => {
            worker.once('message', done)
            worker.once('error', fail)
          }),
        )
      }
    }),
  )
  console.log(`Traits in 3v3, against the same team without (${GAMES} games each)`)
  console.log('  targets: one holder 45-55% wins and fires in >= 8% of games it is fielded; three holders <= 65%')
  console.log('  ±: one standard error; MISS only when more than two of them beyond a target')
  let ok = true
  for (const trait of TRAIT_IDS) {
    const text = LEVELS.flatMap((level) =>
      HOLDERS.map((holders) => {
        const r = results.find((x) => x.trait === trait && x.level === level && x.holders === holders)!
        const hit =
          holders === 1
            ? within(r.winRate, GAMES, 0.45, 0.55) && within(r.triggerRate, r.fielded, 0.08, 1)
            : within(r.winRate, GAMES, 0, 0.65)
        if (!hit) ok = false
        return `Lv${level} x${holders} ${(100 * r.winRate).toFixed(1)}±${(100 * errorOf(r.winRate, GAMES)).toFixed(1)}% t${(100 * r.triggerRate).toFixed(0)}±${(100 * errorOf(r.triggerRate, r.fielded)).toFixed(1)}% r${r.rounds}${hit ? '' : ' MISS'}`
      }),
    )
    console.log(`  ${trait.padEnd(11)} ${TRAITS[trait].name['zh-TW'].padEnd(6, '　')} ${text.join(' | ')}`)
  }
  return ok
}

if (!isMainThread && (workerData as { cell?: Cell }).cell) parentPort!.postMessage(measure((workerData as { cell: Cell }).cell, (workerData as { seed: number }).seed))
