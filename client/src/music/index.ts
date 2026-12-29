import { ARCADE_SONG } from './arcade.ts'
import { BATTLE_SONG } from './battle.ts'
import { HARBOR_SONG } from './harbor.ts'
import { MARKET_SONG } from './market.ts'
import { MOUNTAIN_SONG } from './mountain.ts'
import { TOWER_SONG } from './tower.ts'
import { TOWN_SONG } from './town.ts'
import type { SongData, SongId } from './types.ts'

export const SONGS: Record<SongId, SongData> = {
  town: TOWN_SONG,
  battle: BATTLE_SONG,
  market: MARKET_SONG,
  harbor: HARBOR_SONG,
  arcade: ARCADE_SONG,
  mountain: MOUNTAIN_SONG,
  tower: TOWER_SONG,
}

export * from './parser.ts'
export * from './scheduler.ts'
export * from './sfx.ts'
export * from './synth.ts'
export * from './types.ts'
