import {
  DAILY_PVP_REWARDS,
  ITEM_PRICES,
  STARTERS,
  STARTER_LEVEL,
  dayOf,
  statsOf,
  type ItemId,
  type MonsterSave,
  type PlayerSave,
  type PublicPlayer,
  type StarterId,
} from '@qrm/shared'
import { GameError } from './errors.ts'

export function newPlayer(init: {
  id: string
  tokenHash: string
  name: string
  starter: StarterId
  monsterId: string
  now: number
}): PlayerSave {
  const genome = STARTERS[init.starter]
  return {
    id: init.id,
    tokenHash: init.tokenHash,
    name: init.name,
    coins: 200,
    items: { potion: 3, capsule: 5 },
    party: [init.monsterId],
    monsters: {
      [init.monsterId]: {
        id: init.monsterId,
        genome,
        level: STARTER_LEVEL,
        exp: 0,
        hp: statsOf(genome, STARTER_LEVEL).hp,
        caughtAt: init.now,
      },
    },
    scans: {},
    daily: { day: dayOf(init.now), scans: 0, pvp: 0 },
    trainersBeaten: [],
    pvp: { wins: 0, losses: 0 },
    createdAt: init.now,
  }
}

export function publicPlayer({ tokenHash: _secret, backupHash, ...player }: PlayerSave): PublicPlayer {
  return { ...player, hasBackup: Boolean(backupHash) }
}

export function ownedMonster(player: PlayerSave, id: string): MonsterSave {
  const monster = Object.hasOwn(player.monsters, id) ? player.monsters[id] : undefined
  if (!monster) throw new GameError('not_found')
  return monster
}

export function partyOf(player: PlayerSave): MonsterSave[] {
  return player.party.map((id) => ownedMonster(player, id))
}

/** Resets the daily counters when the Asia/Taipei date has changed. */
export function today(player: PlayerSave, now: number): PlayerSave['daily'] {
  const day = dayOf(now)
  if (player.daily.day !== day) player.daily = { day, scans: 0, pvp: 0 }
  return player.daily
}

export function heal(player: PlayerSave) {
  for (const monster of Object.values(player.monsters)) {
    monster.hp = statsOf(monster.genome, monster.level).hp
  }
}

export function buy(player: PlayerSave, item: ItemId, qty: number) {
  const cost = ITEM_PRICES[item] * qty
  if (cost > player.coins) throw new GameError('not_enough_coins')
  player.coins -= cost
  player.items[item] += qty
}

export function setParty(player: PlayerSave, ids: string[]) {
  if (new Set(ids).size !== ids.length) throw new GameError('invalid_party')
  for (const id of ids) ownedMonster(player, id)
  player.party = ids
}

export function rename(player: PlayerSave, id: string, nickname: string | null) {
  const monster = ownedMonster(player, id)
  if (nickname) monster.nickname = nickname
  else delete monster.nickname
}

export function release(player: PlayerSave, id: string) {
  ownedMonster(player, id)
  const party = player.party.filter((member) => member !== id)
  if (party.length === 0) throw new GameError('last_monster')
  player.party = party
  delete player.monsters[id]
}

export function settlePvp(player: PlayerSave, outcome: 'win' | 'lose' | 'draw', now: number): number {
  const daily = today(player, now)
  if (outcome === 'win') player.pvp.wins += 1
  if (outcome === 'lose') player.pvp.losses += 1
  if (daily.pvp >= DAILY_PVP_REWARDS) return 0
  daily.pvp += 1
  const coins = outcome === 'win' ? 100 : 30
  player.coins += coins
  return coins
}
