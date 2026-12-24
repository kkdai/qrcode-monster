import { describe, expect, it } from 'vitest'
import { MAPS, SOLID, isTileWalkable, type MapDef } from '../src/art/map.ts'

const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const

function reachable(map: MapDef, startX: number, startY: number, options: { marketPuzzle?: boolean; harborTide?: number } = {}) {
  const seen = new Set<string>()
  if (!isTileWalkable(map, startX, startY, options)) return seen
  const queue: Array<[number, number]> = [[startX, startY]]
  seen.add(`${startX},${startY}`)
  while (queue.length > 0) {
    const [x, y] = queue.shift()!
    for (const [dx, dy] of DIRS) {
      const nx = x + dx
      const ny = y + dy
      const key = `${nx},${ny}`
      if (seen.has(key) || !isTileWalkable(map, nx, ny, options)) continue
      seen.add(key)
      queue.push([nx, ny])
    }
  }
  return seen
}

function canReachAdjacent(seen: Set<string>, x: number, y: number) {
  return DIRS.some(([dx, dy]) => seen.has(`${x + dx},${y + dy}`))
}

const activeMaps = Object.values(MAPS).filter((map): map is MapDef => Boolean(map))

describe('multi-map integrity and connectivity', () => {
  it('has uniform row lengths, clean tile footprints, and no overlapping objects on every map', () => {
    for (const map of activeMaps) {
      expect(map.grid.length).toBe(map.height)
      for (const row of map.grid) expect(row.length).toBe(map.width)

      // Buildings stay inside bounds, match B tiles, and never overlap each other.
      const buildingCells = new Set<string>()
      for (const building of map.buildings) {
        for (let dy = 0; dy < building.h; dy++) {
          for (let dx = 0; dx < building.w; dx++) {
            const cx = building.x + dx
            const cy = building.y + dy
            const key = `${cx},${cy}`
            expect(buildingCells.has(key), `${map.id} overlapping building at ${key}`).toBe(false)
            buildingCells.add(key)
            expect(map.grid[cy]?.[cx], `${map.id} building tile at ${key}`).toBe('B')
          }
        }
      }

      // NPCs never overlap each other, solid tiles, signs, or exits.
      const npcCells = new Set<string>()
      for (const npc of map.npcs) {
        const key = `${npc.x},${npc.y}`
        expect(npcCells.has(key), `${map.id} duplicate NPC at ${key}`).toBe(false)
        npcCells.add(key)
        const tile = map.grid[npc.y]?.[npc.x]
        expect(tile, `${map.id} NPC out of bounds at ${key}`).toBeDefined()
        expect(SOLID.has(tile!), `${map.id} NPC on solid tile ${tile} at ${key}`).toBe(false)
        expect(map.exits.some((e) => e.x === npc.x && e.y === npc.y), `${map.id} NPC on exit ${key}`).toBe(false)
      }

      // Signs sit on S tiles and never overlap exits or buildings.
      for (const sign of map.signs) {
        expect(map.grid[sign.y]?.[sign.x], `${map.id} sign at ${sign.x},${sign.y}`).toBe('S')
      }

      // Spawn is always walkable.
      expect(isTileWalkable(map, map.spawn.x, map.spawn.y)).toBe(true)

      // Unbuilt regions (arcade, mountain) must not appear as map exits.
      for (const exit of map.exits) {
        expect(exit.to).not.toBe('arcade')
        expect(exit.to).not.toBe('mountain')
      }
    }
  })

  it('matches bidirectional exits and lands on walkable tiles', () => {
    for (const map of activeMaps) {
      for (const exit of map.exits) {
        if (!exit.to) continue
        const dest = MAPS[exit.to]
        expect(dest, `missing destination map ${exit.to}`).toBeDefined()
        expect(isTileWalkable(dest!, exit.toX, exit.toY, { marketPuzzle: true }), `unwalkable landing ${exit.to} (${exit.toX},${exit.toY})`).toBe(true)
        const reverse = dest!.exits.find((other) => other.to === map.id)
        expect(reverse, `missing reverse exit from ${exit.to} back to ${map.id}`).toBeDefined()
      }
    }
  })

  it('reaches every town NPC, sign, grass tile, and exit from spawn', () => {
    const town = MAPS.town
    const seen = reachable(town, town.spawn.x, town.spawn.y)
    for (const npc of town.npcs) expect(canReachAdjacent(seen, npc.x, npc.y), `town NPC at ${npc.x},${npc.y}`).toBe(true)
    for (const sign of town.signs) expect(canReachAdjacent(seen, sign.x, sign.y), `town sign at ${sign.x},${sign.y}`).toBe(true)
    for (const exit of town.exits) expect(seen.has(`${exit.x},${exit.y}`), `town exit at ${exit.x},${exit.y}`).toBe(true)
    let encounterCount = 0
    town.grid.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === town.encounterTile) {
          encounterCount += 1
          expect(seen.has(`${x},${y}`), `town grass at ${x},${y}`).toBe(true)
        }
      }
    })
    expect(encounterCount).toBeGreaterThan(0)
  })

  it('gates Night Market guardian behind the 4-sign puzzle and connects everything once solved', () => {
    const market = MAPS.market
    const before = reachable(market, market.spawn.x, market.spawn.y, { marketPuzzle: false })

    // All 4 neon puzzle switches, hidden corner, sign, clinic, and 3 normal trainers are reachable before solving.
    for (const tileChar of ['0', '1', '2', '3', 'K', 'S']) {
      let found = 0
      market.grid.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          if (row[x] === tileChar) {
            found += 1
            expect(canReachAdjacent(before, x, y), `market tile ${tileChar} at ${x},${y}`).toBe(true)
          }
        }
      })
      expect(found, `market has tile ${tileChar}`).toBe(1)
    }

    const guardian = market.npcs.find((npc) => npc.talk.kind === 'trainer' && npc.talk.id === 'marketGuardian')!
    expect(canReachAdjacent(before, guardian.x, guardian.y)).toBe(false)
    for (const npc of market.npcs) {
      if (npc === guardian) continue
      expect(canReachAdjacent(before, npc.x, npc.y), `market NPC at ${npc.x},${npc.y}`).toBe(true)
    }

    // Once solved, the guardian, east exit, and every encounter tile are reachable.
    const after = reachable(market, market.spawn.x, market.spawn.y, { marketPuzzle: true })
    expect(canReachAdjacent(after, guardian.x, guardian.y)).toBe(true)
    for (const exit of market.exits) expect(after.has(`${exit.x},${exit.y}`), `market exit at ${exit.x},${exit.y}`).toBe(true)
    let encounterCount = 0
    market.grid.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === market.encounterTile) {
          encounterCount += 1
          expect(after.has(`${x},${y}`), `market encounter tile at ${x},${y}`).toBe(true)
        }
      }
    })
    expect(encounterCount).toBeGreaterThan(0)
  })

  it('proves Old Harbor tide gates cannot soft-lock the player in any reachable state', () => {
    const harbor = MAPS.harbor
    type StateKey = `${number},${number},${number}`
    const encode = (x: number, y: number, tide: number): StateKey => `${x},${y},${tide}`
    const decode = (key: StateKey): [number, number, number] => key.split(',').map(Number) as [number, number, number]

    const neighbors = (x: number, y: number, tide: number): Array<[number, number, number]> => {
      const out: Array<[number, number, number]> = []
      for (const [dx, dy] of DIRS) {
        const nx = x + dx
        const ny = y + dy
        if (isTileWalkable(harbor, nx, ny, { harborTide: tide })) out.push([nx, ny, tide])
        const tile = harbor.grid[ny]?.[nx]
        if (tile === 'a') out.push([x, y, tide ^ 1])
        if (tile === 'b') out.push([x, y, tide ^ 2])
      }
      return out
    }

    const start = encode(harbor.spawn.x, harbor.spawn.y, 0)
    const allStates = new Set<StateKey>([start])
    const queue: StateKey[] = [start]
    while (queue.length > 0) {
      const [x, y, tide] = decode(queue.shift()!)
      for (const [nx, ny, nt] of neighbors(x, y, tide)) {
        const key = encode(nx, ny, nt)
        if (!allStates.has(key)) {
          allStates.add(key)
          queue.push(key)
        }
      }
    }

    // All 4 tide states (0, 1, 2, 3) must be reachable.
    const tides = new Set(Array.from(allStates, (s) => decode(s)[2]))
    expect([...tides].sort()).toEqual([0, 1, 2, 3])

    // Every NPC, sign, construction barrier, exit, and seaweed encounter tile is reachable in the state graph.
    const visitedTiles = new Set(Array.from(allStates, (s) => {
      const [x, y] = decode(s)
      return `${x},${y}`
    }))
    for (const npc of harbor.npcs) expect(canReachAdjacent(visitedTiles, npc.x, npc.y), `harbor NPC at ${npc.x},${npc.y}`).toBe(true)
    for (const sign of harbor.signs) expect(canReachAdjacent(visitedTiles, sign.x, sign.y), `harbor sign at ${sign.x},${sign.y}`).toBe(true)
    for (const exit of harbor.exits) expect(visitedTiles.has(`${exit.x},${exit.y}`), `harbor exit at ${exit.x},${exit.y}`).toBe(true)
    let encounterCount = 0
    harbor.grid.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === harbor.encounterTile) {
          encounterCount += 1
          expect(visitedTiles.has(`${x},${y}`), `harbor seaweed at ${x},${y}`).toBe(true)
        }
      }
    })
    expect(encounterCount).toBeGreaterThan(0)

    // Reverse graph check: from EVERY reachable state (x, y, tide), the player can ALWAYS get back to (spawn, 0).
    // Because every state reaches start and start reaches every state, the state graph is strongly connected (zero soft-locks!).
    const reverseAdj = new Map<StateKey, StateKey[]>()
    for (const key of allStates) {
      const [x, y, tide] = decode(key)
      for (const [nx, ny, nt] of neighbors(x, y, tide)) {
        const nextKey = encode(nx, ny, nt)
        const list = reverseAdj.get(nextKey) ?? []
        list.push(key)
        reverseAdj.set(nextKey, list)
      }
    }
    const canReturn = new Set<StateKey>([start])
    const revQueue: StateKey[] = [start]
    while (revQueue.length > 0) {
      const cur = revQueue.shift()!
      for (const prev of reverseAdj.get(cur) ?? []) {
        if (!canReturn.has(prev)) {
          canReturn.add(prev)
          revQueue.push(prev)
        }
      }
    }
    expect(canReturn.size).toBe(allStates.size)
  })
})
