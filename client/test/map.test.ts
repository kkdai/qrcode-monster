import { describe, expect, it } from 'vitest'
import { MAPS, MECHANISM_TILES, SOLID, isTileWalkable, operate, type MapId, type Mechanisms } from '../src/art/map.ts'

const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const
const maps = Object.values(MAPS)
const START: Mechanisms = { marketPuzzle: false, harborTide: 0, arcadeSwitches: 0, mountainVines: 0 }

interface State extends Mechanisms {
  map: MapId
  x: number
  y: number
}

const keyOf = (s: State) => `${s.map},${s.x},${s.y},${Number(s.marketPuzzle)}${s.harborTide}${s.arcadeSwitches}${s.mountainVines}`

/** Everything one input can do: walk, take an exit, or work the mechanism in front. */
function moves(state: State): State[] {
  const map = MAPS[state.map]
  const out: State[] = []
  for (const [dx, dy] of DIRS) {
    const x = state.x + dx
    const y = state.y + dy
    if (isTileWalkable(map, x, y, state)) {
      const exit = map.exits.find((e) => e.x === x && e.y === y)
      out.push(exit ? { ...state, map: exit.to, x: exit.toX, y: exit.toY } : { ...state, x, y })
    }
    const door = map.exits.find((e) => e.door && e.x === x && e.y === y)
    if (door) out.push({ ...state, map: door.to, x: door.toX, y: door.toY })
    const tile = map.grid[y]?.[x]
    if (tile === undefined) continue
    // The market's four signs are an ordered puzzle that only ever ends solved.
    const next = '0123'.includes(tile) ? { ...state, marketPuzzle: true } : operate(tile, state)
    if (next) out.push(next)
  }
  return out
}

// Region unlocks are the server's business, so every exit counts as open here.
const home: State = { map: 'town', x: MAPS.town.spawn.x, y: MAPS.town.spawn.y, ...START }
const states = new Map<string, State>([[keyOf(home), home]])
const previous = new Map<string, string[]>()
for (const queue = [home]; queue.length > 0; ) {
  const state = queue.pop()!
  const from = keyOf(state)
  for (const next of moves(state)) {
    const key = keyOf(next)
    let list = previous.get(key)
    if (!list) previous.set(key, (list = []))
    list.push(from)
    if (!states.has(key)) {
      states.set(key, next)
      queue.push(next)
    }
  }
}

const stood = new Set(Array.from(states.values(), (s) => `${s.map},${s.x},${s.y}`))
const besides = (map: MapId, x: number, y: number) => DIRS.some(([dx, dy]) => stood.has(`${map},${x + dx},${y + dy}`))

describe('maps', () => {
  it('have uniform rows, buildings on their own tiles and nothing stacked', () => {
    for (const map of maps) {
      expect(map.grid.length).toBe(map.height)
      for (const row of map.grid) expect(row.length).toBe(map.width)

      const taken = new Set<string>()
      const claim = (x: number, y: number, what: string) => {
        expect(taken.has(`${x},${y}`), `${map.id} ${what} overlaps at ${x},${y}`).toBe(false)
        taken.add(`${x},${y}`)
      }
      for (const b of map.buildings) {
        for (let dy = 0; dy < b.h; dy++) {
          for (let dx = 0; dx < b.w; dx++) {
            claim(b.x + dx, b.y + dy, b.id)
            expect(map.grid[b.y + dy]?.[b.x + dx], `${map.id} ${b.id}`).toBe('B')
          }
        }
      }
      for (const npc of map.npcs) {
        claim(npc.x, npc.y, 'npc')
        const tile = map.grid[npc.y]![npc.x]!
        expect(SOLID.has(tile) || tile === map.encounterTile, `${map.id} npc at ${npc.x},${npc.y} stands on ${tile}`).toBe(false)
      }
      // A door is part of the building it leads through.
      for (const exit of map.exits) if (!exit.door) claim(exit.x, exit.y, 'exit')
      for (const sign of map.signs) expect(map.grid[sign.y]?.[sign.x], `${map.id} sign`).toBe('S')
      expect(isTileWalkable(map, map.spawn.x, map.spawn.y)).toBe(true)
    }
  })

  it('pair every exit with one coming back, landing on open ground', () => {
    for (const map of maps) {
      for (const exit of map.exits) {
        const to = MAPS[exit.to]
        expect(isTileWalkable(to, exit.toX, exit.toY, { marketPuzzle: true }), `${map.id} → ${to.id}`).toBe(true)
        expect(to.exits.some((back) => back.to === map.id), `${to.id} → ${map.id}`).toBe(true)
      }
    }
  })

  it('let the player reach every person, sign, mechanism, secret, exit and encounter tile', () => {
    for (const map of maps) {
      for (const npc of map.npcs) expect(besides(map.id, npc.x, npc.y), `${map.id} npc at ${npc.x},${npc.y}`).toBe(true)
      for (const sign of map.signs) expect(besides(map.id, sign.x, sign.y), `${map.id} sign`).toBe(true)
      if (map.secret) expect(besides(map.id, map.secret.x, map.secret.y), `${map.id} secret`).toBe(true)
      for (const exit of map.exits) expect(besides(map.id, exit.x, exit.y), `${map.id} exit`).toBe(true)
      let encounters = 0
      map.grid.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          if (MECHANISM_TILES.includes(row[x]!)) expect(besides(map.id, x, y), `${map.id} mechanism ${row[x]} at ${x},${y}`).toBe(true)
          if (row[x] !== map.encounterTile) continue
          encounters += 1
          expect(stood.has(`${map.id},${x},${y}`), `${map.id} encounter at ${x},${y}`).toBe(true)
        }
      })
      if (map.id !== 'tower') expect(encounters, map.id).toBeGreaterThan(0)
    }
  })

  it('never shut the player in: every reachable state can still walk home', () => {
    // Fast travel is left out on purpose, so no map may rely on it as the way out.
    const homeKeys = [...states].filter(([, s]) => s.map === 'town' && s.x === home.x && s.y === home.y).map(([key]) => key)
    const safe = new Set(homeKeys)
    for (const queue = [...homeKeys]; queue.length > 0; ) {
      for (const before of previous.get(queue.pop()!) ?? []) {
        if (safe.has(before)) continue
        safe.add(before)
        queue.push(before)
      }
    }
    expect([...states.keys()].filter((key) => !safe.has(key)).slice(0, 5)).toEqual([])
  })

  it('never move something solid onto the tile the player is working from', () => {
    for (const state of states.values()) {
      expect(isTileWalkable(MAPS[state.map], state.x, state.y, state), keyOf(state)).toBe(true)
    }
  })

  it('keep the far side of each gate closed until its mechanism is worked', () => {
    const reach = (map: MapId, state: Mechanisms) => {
      const start = MAPS[map].spawn
      const seen = new Set([`${start.x},${start.y}`])
      for (const queue = [[start.x, start.y]]; queue.length > 0; ) {
        const [x, y] = queue.pop()!
        for (const [dx, dy] of DIRS) {
          const [nx, ny] = [x! + dx, y! + dy]
          if (seen.has(`${nx},${ny}`) || !isTileWalkable(MAPS[map], nx, ny, state)) continue
          seen.add(`${nx},${ny}`)
          queue.push([nx, ny])
        }
      }
      return seen
    }
    const guardianOpen = (map: MapId, state: Mechanisms) => {
      const npc = MAPS[map].npcs.find((n) => n.talk.kind === 'trainer' && n.talk.id.endsWith('Guardian'))!
      const seen = reach(map, state)
      return DIRS.some(([dx, dy]) => seen.has(`${npc.x + dx},${npc.y + dy}`))
    }
    expect(guardianOpen('market', START)).toBe(false)
    expect(guardianOpen('arcade', START)).toBe(false)
    expect(guardianOpen('mountain', START)).toBe(false)
  })
})
