import { activeOf, damageOf, legalActions, type Action, type BattleState, type Side } from './battle.ts'
import { moveOf, type MoveId } from './moves.ts'
import { pick, type Rng } from './rng.ts'
import { statsOf } from './stats.ts'

function score(state: BattleState, side: Side, move: MoveId): number {
  const self = activeOf(state.teams[side])
  const foe = activeOf(state.teams[side === 0 ? 1 : 0])
  const { power, cost, effect } = moveOf(move)
  const damage = power > 0 ? Math.min(foe.hp, damageOf(self, foe, move, false, 0.925)) : 0
  const max = statsOf(self.genome, self.level).hp
  let bonus = 0
  if (effect?.type === 'ailment' && !foe.ailment) bonus = effect.chance * foe.hp * 0.2
  if (effect?.type === 'buff' && !self.buff) bonus = max * 0.12
  if (effect?.type === 'heal') bonus = Math.min(max - self.hp, max * effect.ratio) * (self.hp < max / 2 ? 0.8 : 0.1)
  if (effect?.type === 'energy' && self.energy <= 1) bonus = max * 0.1
  const knockout = power > 0 && damage >= foe.hp ? max : 0
  return damage + knockout + bonus - cost * 0.5
}

/** Wild monsters pick any affordable move. Trainers pick the strongest one most of the time. */
export function chooseAiAction(state: BattleState, side: Side, rng: Rng): Action {
  const legal = legalActions(state, side)
  if (state.phase.type === 'replace') return legal[0]!
  const moves = legal.flatMap((action) => (action.type === 'move' ? [action.move] : []))
  if (state.kind === 'wild' || rng() < 0.15) return { type: 'move', move: pick(rng, moves) }
  const best = moves.reduce((a, b) => (score(state, side, b) > score(state, side, a) ? b : a))
  return { type: 'move', move: best }
}
