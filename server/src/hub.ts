import { randomInt as cryptoInt, randomUUID } from 'node:crypto'
import {
  EVENT_SURE_AFTER,
  MAX_MONSTERS,
  PVP_LEVEL,
  RAID_DAILY_ATTEMPTS,
  RAID_ROUNDS,
  cardFallbackCode,
  createBattle,
  createRng,
  dayOf,
  hasCaught,
  isPublicNameAllowed,
  pruneEvents,
  randomGenome,
  withFamily,
  seasonRuleOfTimestamp,
  validateSeasonParty,
  weekIdOf,
  weekNumberOf,
  type Action,
  type BattleSource,
  type BattleState,
  type ClientMessage,
  type EmoteId,
  type PlayerSave,
  type Rewards,
  type Rng,
  type ServerMessage,
  type TeamInit,
} from '@qrm/shared'
import type { Config } from './config.ts'
import { sameHash } from './auth.ts'
import { cloneTeamFor, isBlockedBetween, settleCardAttack, settleCardDefense } from './cards.ts'
import { Events, eventGenome } from './events.ts'
import { planEncounter, resultFor, settleEncounter, type Encounter, type Tally } from './encounters.ts'
import { bonusOffer } from './routes.ts'
import { GameError } from './errors.ts'
import { resolveMutualFriend } from './friends.ts'
import { markSeen, partyOf, publicPlayer, settlePvp } from './game.ts'
import { createLimiter } from './limit.ts'
import { RaidCoordinator, raidBossTeam, raidPlayerTeam, settlePlayerRaid } from './raid.ts'
import { BattleRoom } from './rooms.ts'
import { SeasonSettler, planSeasonSettlement, settleSeasonSide } from './season.ts'
import { noopStats, type Stats } from './stats.ts'
import type { Store } from './store/types.ts'

export interface Connection {
  send(message: ServerMessage): void
  close(): void
  open(): boolean
}

/** What a waiting player will be matched with. */
type Queue = { type: 'room'; code: string } | { type: 'quick' } | { type: 'season' } | { type: 'rematch'; foeId: string; season: boolean }
type Waiting = { playerId: string; queue: Queue }
type BattleEnd = Extract<ServerMessage, { type: 'battle.end' }>
interface PendingInvite {
  inviteId: string
  code: string
  fromId: string
  toId: string
  expiresAt: number
  declined: boolean
  timer: NodeJS.Timeout
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 5 }, () => CODE_ALPHABET[cryptoInt(CODE_ALPHABET.length)]).join('')

function teamFor(player: PlayerSave, pvp: boolean): TeamInit {
  return {
    name: player.name,
    ...(pvp ? {} : { items: player.items }),
    members: partyOf(player).map(({ id, genome, level, nickname, hp, gear, moves }) => ({
      id,
      genome,
      ...(gear ? { gear } : {}),
      ...(moves ? { moves } : {}),
      ...(nickname ? { nickname } : {}),
      ...(pvp ? { level: PVP_LEVEL } : { level, hp }),
    })),
  }
}

/** Who is connected, who is waiting for an opponent, and who is in which battle. */
export class Hub {
  private readonly config: Config
  private readonly store: Store
  private readonly stats: Stats
  private readonly raid: RaidCoordinator
  private readonly season: SeasonSettler
  private readonly connections = new Map<string, { connection: Connection; tokenHash: string }>()
  /** Bumped on every kick so an attach that read the save earlier re-checks before taking the slot. */
  private readonly generations = new Map<string, number>()
  private readonly rooms = new Map<string, BattleRoom>()
  /** Players whose battle is being set up. Claimed synchronously so two starts cannot both pass. */
  private readonly starting = new Set<string>()
  private waiting: Waiting[] = []
  /** Who each player just fought. A rematch needs the pairing to still hold both ways. */
  private readonly lastFoe = new Map<string, { foeId: string; season: boolean }>()
  /** PvP results that ended while their player was disconnected, delivered on the next connect. */
  private readonly missed = new Map<string, BattleEnd>()
  private readonly rng: () => Rng
  private readonly cardChallenges: (key: string) => boolean
  private readonly friendInvites: (key: string) => boolean
  private readonly eventStarts: (key: string) => boolean
  private readonly events: Events
  private readonly invites = new Map<string, PendingInvite>()

  constructor(config: Config, store: Store, stats: Stats = noopStats, raid?: RaidCoordinator, events?: Events, season?: SeasonSettler) {
    this.events = events ?? new Events(store, config.eventPublicKeys, config.now)
    this.config = config
    this.store = store
    this.stats = stats
    this.raid = raid ?? new RaidCoordinator({ store, flushMs: 0, now: config.now })
    this.season = season ?? new SeasonSettler(store, 0)
    const seeds = config.seed === null ? null : createRng(config.seed)
    this.rng = () => createRng(seeds ? seeds() * 2 ** 32 : cryptoInt(2 ** 32))
    this.cardChallenges = createLimiter(config.cardChallengePerHour, 3_600_000, config.now)
    this.eventStarts = createLimiter(config.eventStartPerHour, 3_600_000, config.now)
    this.friendInvites = createLimiter(config.friendInvitePerMinute, 60_000, config.now)
  }

  inBattle(playerId: string) {
    return this.rooms.has(playerId) || this.starting.has(playerId)
  }

  async attach(playerId: string, connection: Connection, tokenHash: string): Promise<boolean> {
    let player: PlayerSave | null
    let generation: number
    for (;;) {
      generation = this.generations.get(playerId) ?? 0
      player = await this.store.get(playerId)
      if ((this.generations.get(playerId) ?? 0) === generation) break
    }
    if (!player || !sameHash(player.tokenHash, tokenHash)) {
      connection.close()
      return false
    }
    if (!connection.open()) return false

    const now = this.config.now()
    let readyPlayer = publicPlayer(player)
    // Only touch the save on the first activity of the Taipei day; concurrent logins serialize inside store.update.
    if (player.lastSeenDay !== dayOf(now)) {
      try {
        const updated = await this.store.update(playerId, (draft) => {
          if (!sameHash(draft.tokenHash, tokenHash)) return { valid: false as const }
          return { valid: true as const, activity: markSeen(draft, now), player: publicPlayer(draft) }
        })
        if (!updated.valid) {
          connection.close()
          return false
        }
        readyPlayer = updated.player
        this.stats.recordActivity(updated.activity, now)
      } catch (error) {
        if (error instanceof GameError && error.code === 'not_found') {
          connection.close()
          return false
        }
        // Stats must never prevent login: log and proceed with the save already read.
        console.error('failed to mark player activity', error)
      }
      // Re-verify after awaiting store.update in case a restore kicked this token or the socket dropped.
      if ((this.generations.get(playerId) ?? 0) !== generation) {
        let fresh: PlayerSave | null
        for (;;) {
          const nextGen = this.generations.get(playerId) ?? 0
          fresh = await this.store.get(playerId)
          if ((this.generations.get(playerId) ?? 0) === nextGen) break
        }
        if (!fresh || !sameHash(fresh.tokenHash, tokenHash)) {
          connection.close()
          return false
        }
        readyPlayer = publicPlayer(fresh)
      }
      if (!connection.open()) return false
    }

    const previous = this.connections.get(playerId)
    this.connections.set(playerId, { connection, tokenHash })
    void this.raid.replayFromSave(player).catch(() => {})
    void this.season.replayFromSave(player).catch(() => {})
    this.stopWaiting(playerId)
    previous?.connection.close()
    const room = this.rooms.get(playerId)
    // Ahead of `ready`, so a client still showing that battle reads the result and not its absence.
    const result = this.missed.get(playerId)
    if (result) {
      this.missed.delete(playerId)
      connection.send(result)
    }
    connection.send({ type: 'ready', player: readyPlayer, battleId: room?.id ?? null })
    room?.reconnect(playerId)
    return true
  }

  /** Evicts any active connection whose token does not match `keepTokenHash`. */
  kick(playerId: string, keepTokenHash?: string) {
    this.generations.set(playerId, (this.generations.get(playerId) ?? 0) + 1)
    const current = this.connections.get(playerId)
    if (!current || (keepTokenHash && sameHash(current.tokenHash, keepTokenHash))) return
    this.connections.delete(playerId)
    this.stopWaiting(playerId)
    this.forgetFoe(playerId)
    this.rooms.get(playerId)?.disconnect(playerId)
    current.connection.close()
  }

  detach(playerId: string, connection: Connection) {
    if (this.connections.get(playerId)?.connection !== connection) return
    this.connections.delete(playerId)
    this.stopWaiting(playerId)
    this.forgetFoe(playerId)
    this.rooms.get(playerId)?.disconnect(playerId)
  }

  async handle(playerId: string, message: Exclude<ClientMessage, { type: 'auth' }>) {
    switch (message.type) {
      case 'battle.start':
        return this.startEncounter(playerId, message.source)
      case 'battle.action':
        return this.act(playerId, message.battleId, message.turn, message.action)
      case 'battle.emote':
        return this.sendEmote(playerId, message.battleId, message.emote)
      case 'friend.invite':
        return this.inviteFriend(playerId, message.handle)
      case 'friend.inviteAccept':
        return this.acceptInvite(playerId, message.inviteId)
      case 'friend.inviteDecline':
        return this.declineInvite(playerId, message.inviteId)
      case 'pvp.create':
        return this.wait(playerId, { type: 'room', code: newCode() })
      case 'pvp.join': {
        const host = this.waiting.find(
          (entry) => entry.queue.type === 'room' && entry.queue.code === message.code && entry.playerId !== playerId,
        )
        if (!host) throw new GameError('room_not_found')
        return this.startPvp(host.playerId, playerId)
      }
      case 'pvp.quick': {
        const other = this.waiting.find((entry) => entry.queue.type === 'quick' && entry.playerId !== playerId)
        return other ? this.startPvp(other.playerId, playerId, false) : this.wait(playerId, { type: 'quick' })
      }
      case 'pvp.season':
        return this.queueSeason(playerId)
      case 'pvp.cancel':
        this.stopWaiting(playerId)
        this.forgetFoe(playerId)
        return this.send(playerId, { type: 'pvp.cancelled' })
      case 'pvp.rematch':
        return this.rematch(playerId)
    }
  }

  close() {
    for (const room of this.rooms.values()) room.dispose()
    this.rooms.clear()
    for (const invite of this.invites.values()) clearTimeout(invite.timer)
    this.invites.clear()
    // Sockets are dropped by the WebSocket layer: closing them here would tell clients they were replaced.
    this.connections.clear()
  }

  private send(playerId: string, message: ServerMessage) {
    this.connections.get(playerId)?.connection.send(message)
  }

  private clearInvitesFrom(playerId: string, notifyTarget: boolean) {
    for (const [id, invite] of this.invites) {
      if (invite.fromId !== playerId) continue
      clearTimeout(invite.timer)
      this.invites.delete(id)
      if (notifyTarget) this.send(invite.toId, { type: 'friend.inviteExpired', inviteId: id })
    }
  }

  private stopWaiting(playerId: string) {
    this.waiting = this.waiting.filter((entry) => entry.playerId !== playerId)
    this.clearInvitesFrom(playerId, true)
  }

  private wait(playerId: string, queue: Queue) {
    if (this.inBattle(playerId)) throw new GameError('busy')
    this.stopWaiting(playerId)
    this.waiting.push({ playerId, queue })
    const mode = queue.type === 'room' ? 'room' : queue.type === 'season' ? 'season' : queue.type === 'quick' ? 'quick' : undefined
    this.send(playerId, {
      type: 'pvp.waiting',
      code: queue.type === 'room' ? queue.code : null,
      ...(mode ? { mode } : {}),
    })
  }

  private async queueSeason(playerId: string) {
    if (this.inBattle(playerId)) throw new GameError('busy')
    // Left in another queue, an opponent could claim this player while the party is being read.
    this.stopWaiting(playerId)
    this.starting.add(playerId)
    try {
      const player = await this.snapshot(playerId)
      const rule = seasonRuleOfTimestamp(this.config.now())
      const check = validateSeasonParty(partyOf(player), rule.id)
      if (!check.ok) throw new GameError('season_party_invalid', check.disallowedIds)
    } finally {
      this.starting.delete(playerId)
    }
    if (!this.connections.has(playerId) || this.inBattle(playerId)) return
    const other = this.waiting.find((entry) => entry.queue.type === 'season' && entry.playerId !== playerId)
    if (other) return this.startPvp(other.playerId, playerId, true)
    this.wait(playerId, { type: 'season' })
  }

  private async rematch(playerId: string) {
    const link = this.lastFoe.get(playerId)
    if (!link || this.lastFoe.get(link.foeId)?.foeId !== playerId) throw new GameError('foe_left')
    if (link.season) {
      const player = await this.snapshot(playerId)
      const check = validateSeasonParty(partyOf(player), seasonRuleOfTimestamp(this.config.now()).id)
      if (!check.ok) throw new GameError('season_party_invalid', check.disallowedIds)
    }
    const asked = this.waiting.some(
      (entry) => entry.playerId === link.foeId && entry.queue.type === 'rematch' && entry.queue.foeId === playerId,
    )
    if (asked) return this.startPvp(link.foeId, playerId, link.season)
    this.wait(playerId, { type: 'rematch', foeId: link.foeId, season: link.season })
    this.send(link.foeId, { type: 'pvp.offer' })
  }

  /** Leaving the result screen ends the chance of a rematch, and the other side hears about it. */
  private forgetFoe(playerId: string) {
    const link = this.lastFoe.get(playerId)
    if (!link) return
    const foeId = link.foeId
    this.lastFoe.delete(playerId)
    if (this.lastFoe.get(foeId)?.foeId !== playerId) return
    this.lastFoe.delete(foeId)
    if (this.waiting.some((entry) => entry.playerId === foeId && entry.queue.type === 'rematch')) this.stopWaiting(foeId)
    this.send(foeId, { type: 'error', code: 'foe_left' })
  }

  private act(playerId: string, battleId: string, turn: number, action: Action) {
    const room = this.rooms.get(playerId)
    if (!room || room.id !== battleId) throw new GameError('not_in_battle')
    const error = room.submit(playerId, turn, action)
    if (error) throw new GameError(error)
  }

  private sendEmote(playerId: string, battleId: string, emote: EmoteId) {
    const room = this.rooms.get(playerId)
    if (!room || room.id !== battleId) throw new GameError('not_in_battle')
    const error = room.emote(playerId, emote, this.config.now(), this.config.emoteCooldownMs)
    if (error) throw new GameError(error)
  }

  private async inviteFriend(inviterId: string, handle: string) {
    if (this.inBattle(inviterId) || this.waiting.some((entry) => entry.playerId === inviterId)) throw new GameError('busy')
    if (!this.friendInvites(inviterId)) throw new GameError('rate_limited')
    this.starting.add(inviterId)
    let inviter: PlayerSave | null
    let target: PlayerSave
    try {
      inviter = await this.store.get(inviterId)
      if (!inviter) throw new GameError('not_found')
      target = await resolveMutualFriend(this.store, inviter, handle)
    } finally {
      this.starting.delete(inviterId)
    }

    // Re-check both sides' live connection & busy state after awaits.
    if (!this.connections.has(inviterId)) return
    if (this.inBattle(inviterId) || this.waiting.some((entry) => entry.playerId === inviterId)) throw new GameError('busy')
    // Uniform error for offline, busy, waiting, or invites disabled so online presence cannot be probed.
    const targetWaiting = this.waiting.some((entry) => entry.playerId === target.id)
    if (!target.friends.acceptInvites || !this.connections.has(target.id) || this.inBattle(target.id) || targetWaiting) {
      throw new GameError('invite_unavailable')
    }

    const code = newCode()
    this.wait(inviterId, { type: 'room', code })
    const inviteId = randomUUID()
    const ttlMs = this.config.friendInviteExpireMs
    const expiresAt = this.config.now() + ttlMs
    const timer = setTimeout(() => {
      const expired = this.invites.get(inviteId)
      if (!expired) return
      this.invites.delete(inviteId)
      if (!expired.declined) this.send(target.id, { type: 'friend.inviteExpired', inviteId })
      const stillWaiting = this.waiting.some(
        (entry) => entry.playerId === inviterId && entry.queue.type === 'room' && entry.queue.code === code,
      )
      if (stillWaiting) {
        this.waiting = this.waiting.filter((entry) => entry.playerId !== inviterId)
        this.send(inviterId, { type: 'error', code: 'invite_no_reply' })
      }
    }, ttlMs)
    this.invites.set(inviteId, { inviteId, code, fromId: inviterId, toId: target.id, expiresAt, declined: false, timer })

    const safeName = isPublicNameAllowed(inviter.name) ? inviter.name : null
    const fallbackCode = cardFallbackCode(inviter.card.id ?? handle)
    this.send(target.id, { type: 'friend.invite', inviteId, fromName: safeName, fallbackCode, ttlMs })
  }

  private async acceptInvite(playerId: string, inviteId: string) {
    const invite = this.invites.get(inviteId)
    if (!invite || invite.toId !== playerId || invite.declined) throw new GameError('invite_expired')
    if (this.config.now() >= invite.expiresAt) {
      clearTimeout(invite.timer)
      this.invites.delete(inviteId)
      throw new GameError('invite_expired')
    }
    if (this.inBattle(playerId)) throw new GameError('busy')
    const isHostWaiting = () =>
      this.waiting.some(
        (entry) => entry.playerId === invite.fromId && entry.queue.type === 'room' && entry.queue.code === invite.code,
      )
    if (!this.connections.has(invite.fromId) || this.inBattle(invite.fromId) || !isHostWaiting()) {
      clearTimeout(invite.timer)
      this.invites.delete(inviteId)
      throw new GameError('invite_expired')
    }

    // Synchronously claim both players before awaiting store reads so simultaneous accepts cannot start two matches.
    clearTimeout(invite.timer)
    this.invites.delete(inviteId)
    this.starting.add(playerId)
    this.starting.add(invite.fromId)
    let canStart = false
    try {
      const [host, guest] = await Promise.all([this.store.get(invite.fromId), this.store.get(playerId)])
      if (!this.connections.has(playerId)) return
      if (!this.connections.has(invite.fromId) || !isHostWaiting()) throw new GameError('invite_expired')
      if (!host || !guest || isBlockedBetween(host, guest)) throw new GameError('friend_not_found')
      const stillFriends =
        host.friends.list.some((item) => item.playerId === guest.id && item.status === 'friend') &&
        guest.friends.list.some((item) => item.playerId === host.id && item.status === 'friend')
      if (!stillFriends) throw new GameError('friend_not_found')
      canStart = true
    } finally {
      this.starting.delete(playerId)
      this.starting.delete(invite.fromId)
    }

    // No await between releasing the guard above and startPvp synchronously reclaiming `this.starting`.
    if (canStart) return this.startPvp(invite.fromId, playerId)
  }

  private declineInvite(playerId: string, inviteId: string) {
    const invite = this.invites.get(inviteId)
    if (!invite || invite.toId !== playerId) return
    // Mark declined silently so the inviter is never told "rejected"; the 60s timeout handles cleanup identically.
    invite.declined = true
  }

  /** A read ordered after every write already in flight. */
  private snapshot(playerId: string) {
    return this.store.update(playerId, (player) => structuredClone(player))
  }

  private async startEncounter(playerId: string, source: BattleSource) {
    if (source.type === 'card') return this.startCardBattle(playerId, source.cardId)
    if (source.type === 'friend') return this.startFriendCloneBattle(playerId, source.handle)
    if (source.type === 'raid') return this.startRaidBattle(playerId)
    if (source.type === 'event') return this.startEventBattle(playerId, source.pass)
    if (source.type === 'bonus') return this.startBonusBattle(playerId, source.bonus)
    if (this.inBattle(playerId) || this.waiting.some((entry) => entry.playerId === playerId)) throw new GameError('busy')
    this.starting.add(playerId)
    try {
      const player = await this.snapshot(playerId)
      const rng = this.rng()
      const encounter = planEncounter(player, source, this.config.now(), rng)
      const team = teamFor(player, false)
      if (team.members.every((member) => member.hp === 0)) throw new GameError('party_fainted')
      const lent = Boolean(encounter.sureCapture) && player.items.capsule + player.items.capsulePlus === 0
      if (lent) {
        team.items = { ...player.items, capsule: 1 }
        encounter.lent = true
      }
      const state = createBattle({
        kind: encounter.kind,
        captureBlock: encounter.captureBlock,
        ...(encounter.sureCapture ? { sureCapture: true } : {}),
        ...(encounter.scanMisses ? { scanMisses: encounter.scanMisses } : {}),
        rule: encounter.rule,
        teams: [team, encounter.foe],
      })
      this.open([playerId, null], state, rng, (final) => this.settlePve(playerId, encounter, final))
    } finally {
      this.starting.delete(playerId)
    }
  }

  private async startEventBattle(playerId: string, pass: string) {
    await this.startSpecial(playerId, { type: 'event', pass }, async () => {
      const event = await this.events.open(pass)
      const now = this.config.now()
      // The entry is what marks a participant, so the total needs no list of players.
      const { player, joined } = await this.store.update(playerId, (draft) => {
        pruneEvents(draft.events, now)
        const joined = !draft.events[event.eventId]
        draft.events[event.eventId] ??= { captures: 0, misses: 0, endsAt: event.endsAt }
        // The organizer may have extended the event since this record was written.
        draft.events[event.eventId]!.endsAt = event.endsAt
        return { player: structuredClone(draft), joined }
      })
      if (joined) await this.store.addEventStats(event.eventId, { participants: 1 })
      const progress = player.events[event.eventId]!
      if (progress.captures >= event.limit) throw new GameError('event_used_up')
      return {
        player,
        misses: progress.misses,
        level: event.level,
        genome: (rng) => eventGenome(event, rng),
        eventId: event.eventId,
        tally: (draft) => {
          const record = (draft.events[event.eventId] ??= { captures: 0, misses: 0, endsAt: event.endsAt })
          return {
            open: () => record.captures < event.limit,
            miss: () => void (record.misses += 1),
            capture: () => {
              record.captures += 1
              record.misses = 0
            },
          }
        },
      }
    })
  }

  private async startBonusBattle(playerId: string, bonus: string) {
    await this.startSpecial(playerId, { type: 'bonus', bonus }, async () => {
      const player = await this.snapshot(playerId)
      const offer = await bonusOffer(this.store, player, bonus, this.config.now())
      const highest = Math.max(...partyOf(player).map((monster) => monster.level))
      return {
        player,
        misses: offer.misses,
        level: Math.max(2, highest),
        genome: (rng) => withFamily(randomGenome(rng), offer.element, offer.family),
        tally: offer.tally,
      }
    })
  }

  /** An encounter that waits for the player until it is captured, and cannot be missed for ever. */
  private async startSpecial(
    playerId: string,
    source: BattleSource,
    prepare: () => Promise<{
      player: PlayerSave
      misses: number
      level: number
      genome(rng: Rng): string
      eventId?: string
      tally(draft: PlayerSave): Tally
    }>,
  ) {
    if (this.inBattle(playerId) || this.waiting.some((entry) => entry.playerId === playerId)) throw new GameError('busy')
    if (!this.eventStarts(playerId)) throw new GameError('rate_limited')
    this.starting.add(playerId)
    try {
      const { player, misses, level, genome, eventId, tally } = await prepare()
      if (Object.keys(player.monsters).length >= MAX_MONSTERS) throw new GameError('storage_full')
      const team = teamFor(player, false)
      if (team.members.every((member) => member.hp === 0)) throw new GameError('party_fainted')

      const rng = this.rng()
      const sureCapture = misses >= EVENT_SURE_AFTER
      const lent = sureCapture && player.items.capsule + player.items.capsulePlus === 0
      if (lent) team.items = { ...player.items, capsule: 1 }
      const foe = { name: 'wild', ai: true, members: [{ id: 'wild', genome: genome(rng), level }] }
      const encounter: Encounter = {
        source,
        kind: 'wild',
        foe,
        captureBlock: null,
        rule: null,
        sureCapture,
        special: { lent, tally },
      }
      const state = createBattle({ kind: 'wild', captureBlock: null, sureCapture, teams: [team, foe] })
      this.open([playerId, null], state, rng, (final) => this.settlePve(playerId, encounter, final, eventId))
    } finally {
      this.starting.delete(playerId)
    }
  }

  private async startPvp(hostId: string, guestId: string, season = false) {
    if (this.inBattle(guestId)) throw new GameError('busy')
    const ids = [hostId, guestId] as const
    this.stopWaiting(hostId)
    this.stopWaiting(guestId)
    for (const id of ids) {
      this.starting.add(id)
      this.lastFoe.delete(id)
      this.missed.delete(id)
    }
    try {
      const [host, guest] = await Promise.all([this.snapshot(hostId), this.snapshot(guestId)])
      if (season) {
        const rule = seasonRuleOfTimestamp(this.config.now())
        const checks = [host, guest].map((player) => validateSeasonParty(partyOf(player), rule.id))
        if (checks.some((check) => !check.ok)) {
          // Released first: `wait` refuses a player still marked as starting.
          for (const id of ids) this.starting.delete(id)
          ids.forEach((id, index) => {
            const check = checks[index]!
            if (!check.ok) this.send(id, { type: 'error', code: 'season_party_invalid', monsters: check.disallowedIds })
            else if (this.connections.has(id)) this.wait(id, { type: 'season' })
          })
          return
        }
      }
      const battleId = randomUUID()
      const state = createBattle({ kind: 'pvp', teams: [teamFor(host, true), teamFor(guest, true)] })
      this.open([hostId, guestId], state, this.rng(), (final) => this.settleMatch(ids, final, battleId, season), {
        battleId,
        ...(season ? { season: true } : {}),
      })
    } catch (error) {
      this.send(hostId, { type: 'error', code: 'server_error' })
      throw error
    } finally {
      for (const id of ids) this.starting.delete(id)
    }
  }

  private async startCardBattle(playerId: string, cardId: string) {
    if (this.inBattle(playerId) || this.waiting.some((entry) => entry.playerId === playerId)) throw new GameError('busy')
    if (!this.cardChallenges(playerId)) throw new GameError('rate_limited')
    this.starting.add(playerId)
    try {
      const ownerId = await this.store.getCardOwner(cardId)
      if (!ownerId) throw new GameError('card_unavailable')
      if (ownerId === playerId) throw new GameError('self_challenge')
      const [attacker, defender] = await Promise.all([this.snapshot(playerId), this.store.get(ownerId)])
      if (!defender || defender.card.id !== cardId || defender.card.paused || isBlockedBetween(attacker, defender)) {
        throw new GameError('card_unavailable')
      }
      const { team: cloneTeam, fallbackCode } = cloneTeamFor(defender, cardId)
      const state = createBattle({
        kind: 'pvp',
        teams: [teamFor(attacker, true), cloneTeam],
      })
      this.open([playerId, null], state, this.rng(), (final) => this.settleCardBattle(playerId, ownerId, final), {
        clone: true,
        ...(fallbackCode ? { foeFallbackCode: fallbackCode } : {}),
      })
    } finally {
      this.starting.delete(playerId)
    }
  }

  private async startFriendCloneBattle(playerId: string, handle: string) {
    if (this.inBattle(playerId) || this.waiting.some((entry) => entry.playerId === playerId)) throw new GameError('busy')
    if (!this.cardChallenges(playerId)) throw new GameError('rate_limited')
    this.starting.add(playerId)
    try {
      const attacker = await this.snapshot(playerId)
      const defender = await resolveMutualFriend(this.store, attacker, handle)
      if (defender.card.paused) throw new GameError('card_unavailable')
      const { team: cloneTeam, fallbackCode } = cloneTeamFor(defender, defender.card.id ?? handle)
      const state = createBattle({
        kind: 'pvp',
        teams: [teamFor(attacker, true), cloneTeam],
      })
      this.open([playerId, null], state, this.rng(), (final) => this.settleCardBattle(playerId, defender.id, final), {
        clone: true,
        ...(fallbackCode ? { foeFallbackCode: fallbackCode } : {}),
      })
    } finally {
      this.starting.delete(playerId)
    }
  }

  private async startRaidBattle(playerId: string) {
    if (this.inBattle(playerId) || this.waiting.some((entry) => entry.playerId === playerId)) throw new GameError('busy')
    this.starting.add(playerId)
    try {
      const now = this.config.now()
      const weekId = weekIdOf(now)
      const weekNumber = weekNumberOf(now)
      const [player, weekRec] = await Promise.all([this.snapshot(playerId), this.raid.ensureWeek(weekId)])
      const live = this.raid.effectiveSummary(weekId, weekRec)
      if (live.defeated) throw new GameError('raid_defeated')
      const attemptsToday = player.raid.day === dayOf(now) ? player.raid.attempts : 0
      if (attemptsToday >= RAID_DAILY_ATTEMPTS) throw new GameError('raid_limit')

      const playerTeam = raidPlayerTeam(player)
      const maxLevel = Math.max(...playerTeam.members.map((m) => m.level))
      const startBossHp = live.hp
      const bossTeam = raidBossTeam(weekNumber, maxLevel, startBossHp, live.maxHp)
      const state = createBattle({
        kind: 'raid',
        teams: [playerTeam, bossTeam],
        maxRounds: RAID_ROUNDS,
      })
      const battleId = randomUUID()
      this.open([playerId, null], state, this.rng(), (final) => this.settleRaidBattle(playerId, weekId, startBossHp, battleId, final), {
        battleId,
      })
    } finally {
      this.starting.delete(playerId)
    }
  }

  private open(
    players: [string, string | null],
    state: BattleState,
    rng: Rng,
    settle: (state: BattleState) => Promise<void>,
    extra: { clone?: boolean; season?: boolean; foeFallbackCode?: string; battleId?: string } = {},
  ) {
    const pvp = players[1] !== null
    const seated = players.filter((id) => id !== null)
    const room = new BattleRoom({
      id: extra.battleId ?? randomUUID(),
      state,
      players,
      rng,
      turnMs: pvp ? this.config.pvpTurnMs : null,
      disconnectMs: pvp ? this.config.pvpDisconnectMs : this.config.pveDisconnectMs,
      ...(extra.clone ? { clone: true } : {}),
      ...(extra.season ? { season: true } : {}),
      ...(extra.foeFallbackCode ? { foeFallbackCode: extra.foeFallbackCode } : {}),
      send: (playerId, message) => this.send(playerId, message),
      settle,
      closed: () => {
        for (const id of seated) if (this.rooms.get(id) === room) this.rooms.delete(id)
      },
    })
    for (const id of seated) this.rooms.set(id, room)
    room.start()
    for (const id of seated) if (!this.connections.has(id)) room.disconnect(id)
  }

  private async settlePve(playerId: string, encounter: Encounter, state: BattleState, eventId?: string) {
    const now = this.config.now()
    const caughtId = randomUUID()
    const { rewards, player, activity, firstScan, firstCatch } = await this.store.update(playerId, (draft) => {
      // Derived from the pre-settlement draft so transaction retries never double-count.
      const hadNoScans = Object.keys(draft.scans).length === 0
      const hadNoCatch = !hasCaught(draft)
      const rewards = settleEncounter(draft, encounter, state, now, caughtId)
      return {
        rewards,
        activity: markSeen(draft, now),
        player: publicPlayer(draft),
        firstScan: encounter.source.type === 'scan' && hadNoScans,
        firstCatch: hadNoCatch && rewards.caught !== null,
      }
    })
    this.stats.recordActivity(activity, now)
    this.stats.record(
      {
        battles: 1,
        ...(encounter.source.type === 'scan' ? { scans: 1 } : {}),
        ...(firstScan ? { firstScans: 1 } : {}),
        ...(rewards.caught !== null ? { catches: 1 } : {}),
        ...(firstCatch ? { firstCatches: 1 } : {}),
        ...(rewards.quests?.allDone ? { questsAllDone: 1 } : {}),
      },
      now,
    )
    if (eventId && rewards.caught !== null) {
      await this.store
        .addEventStats(eventId, { captures: 1 })
        .catch((error) => console.error('failed to count an event capture', error))
    }
    this.release(playerId)
    this.send(playerId, { type: 'battle.end', result: resultFor(state, 0), rewards, player })
  }

  private async settleMatch(ids: readonly [string, string], state: BattleState, battleId: string, season: boolean) {
    const now = this.config.now()
    // Recorded before either side hears the result, so an immediate rematch request finds it.
    ids.forEach((id, index) => {
      if (this.connections.has(id)) this.lastFoe.set(id, { foeId: ids[index === 0 ? 1 : 0], season })
    })

    const outcomes: readonly ['win' | 'lose' | 'draw', 'win' | 'lose' | 'draw'] = [
      resultFor(state, 0) as 'win' | 'lose' | 'draw',
      resultFor(state, 1) as 'win' | 'lose' | 'draw',
    ]
    const bothDisconnected = state.phase.type === 'over' && state.phase.reason === 'disconnect' && state.phase.winner === null

    let seasonPlan: ReturnType<typeof planSeasonSettlement> | null = null
    if (season) {
      const [saveA, saveB] = await Promise.all([this.store.get(ids[0]), this.store.get(ids[1])])
      if (saveA && saveB) {
        seasonPlan = planSeasonSettlement({
          battleId,
          now,
          players: [saveA, saveB],
          outcomes,
          bothDisconnected,
        })
      }
    }

    const done: [boolean, boolean] = [false, false]
    const results = await Promise.allSettled(
      ids.map(async (playerId, index) => {
        const side: 0 | 1 = index === 0 ? 0 : 1
        const result = outcomes[side]
        const superHits = state.teams[side].superHits
        const { coins, quests, seasonReward, player, activity } = await this.store.update(playerId, (draft) => {
          const settled = settlePvp(draft, result, superHits, now)
          const seasonReward = seasonPlan ? settleSeasonSide(draft, side, seasonPlan, now) : undefined
          return { ...settled, seasonReward, activity: markSeen(draft, now), player: publicPlayer(draft) }
        })
        done[side] = true
        this.stats.recordActivity(activity, now)
        if (quests?.allDone) this.stats.record({ questsAllDone: 1 }, now)
        this.release(playerId)
        const rewards: Rewards = {
          coins,
          whiteout: null,
          growth: [],
          caught: null,
          firstClear: false,
          quests,
          ...(seasonReward ? { season: seasonReward } : {}),
        }
        const end: BattleEnd = { type: 'battle.end', result, rewards, player }
        if (this.connections.has(playerId)) this.send(playerId, end)
        else this.missed.set(playerId, end)
      }),
    )

    // Retries a side that failed to persist, and drops the notes once both have it.
    if (seasonPlan?.counted) await this.season.track(seasonPlan, now, done)
    this.stats.record({ battles: 1, pvpMatches: 1 }, now)

    for (let i = 0; i < results.length; i++) {
      const r = results[i]!
      if (r.status === 'rejected') {
        console.error('failed to settle pvp side', ids[i], r.reason)
        this.release(ids[i]!)
        if (this.connections.has(ids[i]!)) this.send(ids[i]!, { type: 'error', code: 'server_error' })
      }
    }
  }

  private async settleCardBattle(attackerId: string, defenderId: string, state: BattleState) {
    const now = this.config.now()
    const outcome = resultFor(state, 0) as 'win' | 'lose' | 'draw'
    const reason = state.phase.type === 'over' ? state.phase.reason : null
    const abandoned = reason === 'forfeit' || reason === 'disconnect'
    // Both attacker defeat (including forfeit/disconnect) and draw count as a successful defense hold.
    const held = abandoned || outcome !== 'win'
    const superHits = state.teams[0].superHits

    const { coins, quests, player, activity } = await this.store.update(attackerId, (draft) => {
      if (abandoned) {
        return { coins: 0, quests: null, activity: markSeen(draft, now), player: publicPlayer(draft) }
      }
      const settled = settleCardAttack(draft, defenderId, outcome, superHits, now)
      return { ...settled, activity: markSeen(draft, now), player: publicPlayer(draft) }
    })

    // Defender's save is updated in its own transaction, touching ONLY defense log & coins.
    try {
      await this.store.update(defenderId, (draft) => {
        settleCardDefense(draft, attackerId, held, now)
      })
    } catch (error) {
      console.error('failed to record card defense', defenderId, error)
    }

    this.stats.recordActivity(activity, now)
    this.stats.record({ battles: 1, ...(quests?.allDone ? { questsAllDone: 1 } : {}) }, now)
    this.release(attackerId)
    const rewards = { coins, whiteout: null, growth: [], caught: null, firstClear: false, quests }
    if (this.connections.has(attackerId)) {
      this.send(attackerId, { type: 'battle.end', result: outcome, rewards, player })
    }
  }

  private async settleRaidBattle(playerId: string, weekId: string, startBossHp: number, battleId: string, state: BattleState) {
    const now = this.config.now()
    const endBossHp = state.teams[1].members[0]?.hp ?? startBossHp
    const damage = Math.max(0, startBossHp - endBossHp)
    const superHits = state.teams[0].superHits
    const dealtFinishingBlow = endBossHp === 0

    // Player save is the single source of truth: persist cumulative weekly damage FIRST (guarded by battleId).
    // If the save write fails, the aggregator is never updated so shared damage never increases.
    const { quests, weeklyDamage, player, activity } = await this.store.update(playerId, (draft) => {
      const settled = settlePlayerRaid(draft, weekId, battleId, damage, dealtFinishingBlow, superHits, now)
      return {
        ...settled,
        activity: markSeen(draft, now),
        player: publicPlayer(draft),
      }
    })

    const live = await this.raid.recordDamage(weekId, { playerId, damage: weeklyDamage })

    this.stats.recordActivity(activity, now)
    this.stats.record({ battles: 1, ...(quests?.allDone ? { questsAllDone: 1 } : {}) }, now)
    this.release(playerId)
    const result = live.defeated ? 'win' : resultFor(state, 0)
    const rewards = {
      coins: 0,
      whiteout: null,
      growth: [],
      caught: null,
      firstClear: false,
      quests,
      raid: {
        weekId,
        damage,
        totalDamage: live.totalDamage,
        hp: live.hp,
        maxHp: live.maxHp,
        defeated: live.defeated,
      },
    }
    if (this.connections.has(playerId)) {
      this.send(playerId, { type: 'battle.end', result, rewards, player })
    }
  }

  /** Frees the player before they hear the battle ended, so their next request is not rejected. */
  private release(playerId: string) {
    this.rooms.delete(playerId)
  }
}
