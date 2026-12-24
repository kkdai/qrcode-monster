/**
 * Pins what a QR code means and how battles below the trait level play out, so later changes cannot
 * quietly reshuffle monsters players already own. The fixtures were recorded before traits existed.
 */
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  RULE_IDS,
  STARTERS,
  TRAINERS,
  chooseAiAction,
  createBattle,
  createRng,
  familyKeyOf,
  legalActions,
  movesOf,
  randomGenome,
  randomInt,
  resolve,
  speciesOf,
  statsOf,
  type Action,
  type Genome,
} from '../../shared/src/index.ts'
import { genomeOf } from '../src/about/genome.ts'
import { SAMPLES, sampleText } from '../src/about/samples.ts'
import { BOBA, PEPPINCH, RADIOPUP, YAMOLE, showcaseGenome } from '../src/about/showcase.ts'
import { drawMonster } from '../src/sprites/monster.ts'

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)

const trainerGenomes: Genome[] = Object.values(TRAINERS).flatMap((trainer) => trainer.team.map((member) => member.genome))

/** Region trainers are given traits through byte 31, so their rows leave it out; everything else is pinned whole. */
const pinned = (genome: Genome) => (trainerGenomes.includes(genome) ? genome.slice(0, 62) : genome)

async function genomes(): Promise<Genome[]> {
  const rng = createRng(7)
  return [
    ...Object.values(STARTERS),
    ...trainerGenomes,
    ...(await Promise.all(SAMPLES.map(({ slug }) => genomeOf(sampleText(slug))))),
    ...[PEPPINCH, BOBA, RADIOPUP, YAMOLE].map(({ element, family }) => showcaseGenome(element, family)),
    ...Array.from({ length: 200 }, () => randomGenome(rng)),
  ]
}

describe('locked monsters', () => {
  it('keeps element, rarity, family, stats, moves and looks of every pinned genome', async () => {
    const rows = (await genomes()).map((genome) => {
      const { element, rarity, base } = speciesOf(genome)
      const looks = ([1, 2, 3] as const).flatMap((stage) => [false, true].map((back) => Array.from(drawMonster(genome, stage, back).pixels)))
      return [
        pinned(genome),
        element,
        rarity,
        familyKeyOf(genome),
        base,
        [1, 10, 25, 50].map((level) => statsOf(genome, level)),
        [1, 6, 14].map((level) => movesOf(genome, level)),
        digest(looks),
      ]
    })
    await expect(rows.map((row) => JSON.stringify(row)).join('\n')).toMatchFileSnapshot('fixtures/monsters.lock')
  }, 60_000)
})

describe('locked battles', () => {
  it('plays identical battles for the same seed while every monster is below level 20', async () => {
    const lines: string[] = []
    for (let seed = 1; seed <= 300; seed++) {
      const rng = createRng(seed)
      const rule = seed % 2 ? null : RULE_IDS[(seed / 2) % RULE_IDS.length]!
      const team = (name: string) => ({
        name,
        ai: name === 'b',
        items: { potion: 2, tonic: 1 },
        members: [0, 1, 2].map((i) => ({ id: `${name}${i}`, genome: randomGenome(rng), level: randomInt(rng, 5, 19) })),
      })
      let state = createBattle({ kind: 'trainer', rule, teams: [team('a'), team('b')] })
      const events: unknown[] = []
      while (state.phase.type !== 'over') {
        const actions = ([0, 1] as const).map((side): Action | null => {
          const legal = legalActions(state, side).filter((action) => action.type !== 'forfeit')
          if (legal.length === 0) return null
          return rng() < 0.2 ? legal[Math.floor(rng() * legal.length)]! : chooseAiAction(state, side, rng)
        })
        const step = resolve(state, [actions[0]!, actions[1]!], rng)
        state = step.state
        events.push(step.events)
      }
      lines.push(`${seed} ${rule ?? '-'} ${state.rounds} ${state.phase.winner} ${digest(events)}`)
    }
    await expect(lines.join('\n')).toMatchFileSnapshot('fixtures/battles.lock')
  }, 60_000)
})
