import type Phaser from 'phaser'
import {
  LANGUAGES,
  TRAINERS,
  type ApplyPresetResponse,
  type BackupResponse,
  type BattleSource,
  type CardResponse,
  type ConfigResponse,
  type CreatePlayerResponse,
  type DexClaimResponse,
  type EmoteId,
  type ErrorCode,
  type EventPreview,
  type FriendScanResponse,
  type FriendStatus,
  type FriendsResponse,
  type Language,
  type MyCardResponse,
  type PlayerResponse,
  type PublicCard,
  type PublicPlayer,
  type PublicRaidStatus,
  type PublicSeasonStatus,
  type RaidClaimResponse,
  type RaidResponse,
  type RegionId,
  type ReleaseResponse,
  type ReportReason,
  type RestoreResponse,
  type RoutesResponse,
  type FestivalId,
  type SeasonClaimResponse,
  type SeasonResponse,
  type FestivalResponse,
  type ServerMessage,
  type Side,
  type StarterId,
} from '@qrm/shared'
import { isBackupCard, isBackupSecret, parseBackupHash, randomSecret } from './backup.ts'
import { parseCardHash } from './card.ts'
import { parseEventHash, type ParsedEvent } from './event.ts'
import { setLanguage } from './i18n.ts'
import { setOfficialOrigins } from './origins.ts'
import { ApiError, Link, api, type LinkState } from './net.ts'

const TOKEN_KEY = 'qrm.token'
const LANGUAGE_KEY = 'qrm.lang'
const PENDING_RESTORE_KEY = 'qrm.pendingRestore'
const CARD_KEY = 'qrm.incomingCard'
const EVENT_KEY = 'qrm.event'
const BATTLE_SOURCE_KEY = 'qrm.battleSource'

/** An event link or scan that has not been played yet. `pass` outlives a rotating token. */
export type IncomingEvent = { kind: 'valid'; token: string; pass?: string } | { kind: 'broken' }

export type Notice = 'battleLost' | 'towerReset' | 'saveFailed' | 'missedWin' | 'missedLose' | 'missedDraw'
const INVITE_KEY = 'qrm.invite'
const MISSED = { win: 'missedWin', lose: 'missedLose', draw: 'missedDraw' } as const

/** Messages that drive the battle scene, consumed in order. */
export type BattleMessage =
  /** `at` is when it arrived: its countdowns run from then, not from when the animations reach it. */
  | (Extract<ServerMessage, { type: 'battle.state' | 'battle.turn' }> & { at: number })
  | Extract<ServerMessage, { type: 'battle.end' }>
  | { type: 'abort'; notice: Notice }
  | { type: 'rejected'; code: ErrorCode }

/** Matchmaking, shared by the lobby and the screen after a match. */
export interface Lobby {
  /** Set while the server holds a place for us. `code` is the room to share, if we made one. */
  waiting: { code: string | null; mode?: 'room' | 'quick' | 'season'; startedAt: number } | null
  /** The last opponent is asking for a rematch. */
  offered: boolean
}

class Queue<T> {
  private items: T[] = []
  private waiter: ((item: T) => void) | null = null

  push(item: T) {
    if (this.waiter) {
      const done = this.waiter
      this.waiter = null
      done(item)
    } else this.items.push(item)
  }

  next(): Promise<T> {
    const item = this.items.shift()
    return item ? Promise.resolve(item) : new Promise((done) => (this.waiter = done))
  }

  some(test: (item: T) => boolean) {
    return this.items.some(test)
  }

  clear() {
    this.items = []
    this.waiter = null
  }
}

function readEvent(): IncomingEvent | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(EVENT_KEY) ?? 'null') as Partial<{ kind: string; token: string; pass: string }> | null
    if (stored?.kind === 'broken') return { kind: 'broken' }
    if (stored?.kind !== 'valid' || typeof stored.token !== 'string') return null
    return { kind: 'valid', token: stored.token, ...(typeof stored.pass === 'string' ? { pass: stored.pass } : {}) }
  } catch {
    return null
  }
}

class App {
  game!: Phaser.Game
  player: PublicPlayer | null = null
  token: string | null = localStorage.getItem(TOKEN_KEY)
  linkState: LinkState = 'online'
  readonly battle = new Queue<BattleMessage>()
  private link: Link | null = null
  /** Set while a battle is being requested or played. */
  inBattle = false
  /** Active battle rule group, used to describe disconnect consequences accurately. */
  battleMode: 'pve' | 'pvp' | 'clone' | 'raid' | null = null
  /** Region of the active battle, used to theme the battle arena background. */
  battleRegion: RegionId | null = null
  /** Source type of the active battle, kept across mid-battle reloads for result hints. */
  battleSource: BattleSource['type'] | null = (sessionStorage.getItem(BATTLE_SOURCE_KEY) as BattleSource['type'] | null) ?? null
  private pendingStart: { done: () => void; fail: (code: ErrorCode | 'network') => void } | null = null
  /** Shown by the town the next time it opens. */
  notice: Notice | null = null
  lobby: Lobby = { waiting: null, offered: false }
  /** The screen showing `lobby`. Called when it changes, with the reason (and optional invalid monster IDs) when something failed. */
  onLobby: (problem?: ErrorCode | 'network', monsters?: string[]) => void = () => {}
  /** Room code from a share link, kept until it is joined, even across the intro or a reload. */
  invite: string | null = sessionStorage.getItem(INVITE_KEY)
  /** Backup card read from `#backup=...` on load; kept only in memory and stripped from the URL. */
  incomingBackup: { kind: 'valid'; card: string } | { kind: 'broken' } | null = null
  /** Public trainer card read from `#card=...` on load; survives intro for new players. */
  incomingCard: { kind: 'valid'; cardId: string } | { kind: 'broken' } | null = null
  /** The festival the server last reported, so the town can dress up before the next answer. */
  festivalId: FestivalId | null = null
  private event: IncomingEvent | null = null
  private peeking: Promise<unknown> | null = null
  /** Set when startup recovery finishes an interrupted restore, so the town prompts for a new card. */
  justRestored = false
  /** Set when a pending restore fails with `backup_invalid` on startup. */
  pendingRestoreFailed = false
  /** One-time live PvP invite from a mutual friend, displayed once when in town before expiry. */
  incomingInvite: { inviteId: string; fromName: string | null; fallbackCode: string; expiresAt: number } | null = null
  onInvite: () => void = () => {}
  onEmote: (side: Side, emote: EmoteId) => void = () => {}

  constructor() {
    const stored = localStorage.getItem(LANGUAGE_KEY) as Language | null
    setLanguage(stored && LANGUAGES.includes(stored) ? stored : 'zh-TW')
    void api<ConfigResponse>('GET', '/api/config', null).then((config) => setOfficialOrigins(config.origins), () => {})

    const url = new URL(location.href)
    let dirty = false
    const event = parseEventHash(url.hash)
    if (event) {
      this.setEvent(event)
      url.hash = ''
      dirty = true
      // Fetches the pass at once: a new player is still minutes away from being able to start.
      if (event.kind === 'valid') this.peeking = this.peekEvent(null).catch(() => {})
    } else this.event = readEvent()
    const backup = event ? null : parseBackupHash(url.hash)
    if (backup) {
      this.incomingBackup = backup
      url.hash = ''
      dirty = true
    } else {
      const card = event ? null : parseCardHash(url.hash)
      if (card) {
        this.incomingCard = card
        sessionStorage.setItem(CARD_KEY, JSON.stringify(card))
        url.hash = ''
        dirty = true
      } else {
        const storedCard = sessionStorage.getItem(CARD_KEY)
        if (storedCard) {
          try {
            const parsed = JSON.parse(storedCard) as { kind?: unknown; cardId?: unknown }
            if (parsed.kind === 'valid' && typeof parsed.cardId === 'string') {
              this.incomingCard = { kind: 'valid', cardId: parsed.cardId }
            } else if (parsed.kind === 'broken') {
              this.incomingCard = { kind: 'broken' }
            }
          } catch {
            sessionStorage.removeItem(CARD_KEY)
          }
        }
      }
    }
    const room = url.searchParams.get('room')?.trim().toUpperCase()
    if (room !== undefined) {
      if (/^[A-Z0-9]{5}$/.test(room)) {
        this.invite = room
        sessionStorage.setItem(INVITE_KEY, room)
      }
      // A later reload must not try the same room again.
      url.searchParams.delete('room')
      dirty = true
    }
    if (dirty) history.replaceState(null, '', url)
  }

  hasEvent(): boolean {
    return this.event !== null
  }

  currentEvent() {
    return this.event
  }

  setEvent(event: ParsedEvent) {
    this.event = event
    sessionStorage.setItem(EVENT_KEY, JSON.stringify(event))
  }

  clearEvent() {
    this.event = null
    sessionStorage.removeItem(EVENT_KEY)
  }

  /** Asks the server what the pending event is. Tries the pass first, so one scan counts once. */
  async peekEvent(token = this.token): Promise<EventPreview> {
    const first = this.peeking
    this.peeking = null
    await first
    const event = this.event
    if (event?.kind !== 'valid') throw new ApiError('event_invalid')
    const ask = (body: object) => api<EventPreview>('POST', '/api/event/peek', token, body)
    let preview: EventPreview
    try {
      preview = await ask(event.pass ? { pass: event.pass } : { token: event.token })
    } catch (error) {
      if (!event.pass || !(error instanceof ApiError) || error.code !== 'event_expired') throw error
      preview = await ask({ token: event.token })
    }
    if (this.event === event) {
      this.event = { ...event, pass: preview.pass }
      sessionStorage.setItem(EVENT_KEY, JSON.stringify(this.event))
    }
    return preview
  }

  takeIncomingBackup() {
    const backup = this.incomingBackup
    this.incomingBackup = null
    return backup
  }

  hasIncomingCard(): boolean {
    return this.incomingCard !== null
  }

  takeIncomingCard() {
    const card = this.incomingCard
    this.incomingCard = null
    sessionStorage.removeItem(CARD_KEY)
    return card
  }

  hasPendingRestore(): boolean {
    return this.readPendingRestore() !== null
  }

  discardPendingRestore() {
    localStorage.removeItem(PENDING_RESTORE_KEY)
  }

  private readPendingRestore(): { card: string; secret: string } | null {
    const raw = localStorage.getItem(PENDING_RESTORE_KEY)
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as { card?: unknown; secret?: unknown }
      if (typeof parsed.card === 'string' && typeof parsed.secret === 'string' && isBackupCard(parsed.card) && isBackupSecret(parsed.secret)) {
        return { card: parsed.card, secret: parsed.secret }
      }
    } catch {
      // Corrupt entry: discard it.
    }
    localStorage.removeItem(PENDING_RESTORE_KEY)
    return null
  }

  async createBackup(): Promise<string> {
    const { card, player } = await api<BackupResponse>('POST', '/api/backup', this.token)
    this.player = player
    return card
  }

  /** Persists `{ card, secret }` before sending so a lost response can retry with the same secret. */
  async restore(card: string, existingSecret?: string): Promise<void> {
    const secret = existingSecret ?? randomSecret()
    localStorage.setItem(PENDING_RESTORE_KEY, JSON.stringify({ card, secret }))
    try {
      const { token, player } = await api<RestoreResponse>('POST', '/api/restore', null, { card, secret })
      localStorage.removeItem(PENDING_RESTORE_KEY)
      localStorage.setItem(TOKEN_KEY, token)
      this.token = token
      this.player = player
      this.inBattle = false
      this.battleMode = null
      this.battle.clear()
      this.lobby = { waiting: null, offered: false }
      this.linkState = 'online'
      this.connect()
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'backup_invalid' || error.code === 'bad_request')) {
        localStorage.removeItem(PENDING_RESTORE_KEY)
      }
      throw error
    }
  }

  async finishPendingRestore(): Promise<'restored' | 'invalid' | 'none'> {
    const pending = this.readPendingRestore()
    if (!pending) return 'none'
    try {
      await this.restore(pending.card, pending.secret)
      return 'restored'
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'backup_invalid' || error.code === 'bad_request')) {
        return 'invalid'
      }
      throw error
    }
  }

  takeInvite(): string | null {
    const code = this.invite
    this.invite = null
    sessionStorage.removeItem(INVITE_KEY)
    return code
  }

  chooseLanguage(language: Language) {
    localStorage.setItem(LANGUAGE_KEY, language)
    setLanguage(language)
  }

  /** Loads the save for the stored token. False means there is no usable account. */
  async resume(): Promise<boolean> {
    if (!this.token) return false
    try {
      await this.refresh()
    } catch (error) {
      if (error instanceof ApiError && error.code === 'unauthorized') {
        localStorage.removeItem(TOKEN_KEY)
        this.token = null
        return false
      }
      throw error
    }
    this.connect()
    return true
  }

  async register(name: string, starter: StarterId): Promise<'created' | 'restored'> {
    // Finish any interrupted restore first so a lost response never strands the player's old save.
    const pending = await this.finishPendingRestore()
    if (pending === 'restored') return 'restored'
    const { token, player } = await api<CreatePlayerResponse>('POST', '/api/players', null, { name, starter })
    localStorage.setItem(TOKEN_KEY, token)
    this.token = token
    this.player = player
    this.connect()
    return 'created'
  }

  async refresh() {
    this.player = (await api<PlayerResponse>('GET', '/api/me', this.token)).player
  }

  async post(path: string, body: unknown = {}) {
    this.player = (await api<PlayerResponse>('POST', path, this.token, body)).player
  }

  async claimDex(): Promise<DexClaimResponse['reward']> {
    const response = await api<DexClaimResponse>('POST', '/api/dex/claim', this.token, {})
    this.player = response.player
    return response.reward
  }

  async releaseMonster(id: string): Promise<ReleaseResponse> {
    const response = await api<ReleaseResponse>('POST', `/api/monsters/${id}/release`, this.token, {})
    this.player = response.player
    return response
  }

  async releaseMonsters(ids: string[]): Promise<ReleaseResponse> {
    const response = await api<ReleaseResponse>('POST', '/api/monsters/release', this.token, { ids })
    this.player = response.player
    return response
  }

  async applyPreset(slot: number): Promise<ApplyPresetResponse> {
    const response = await api<ApplyPresetResponse>('POST', `/api/presets/${slot}/apply`, this.token, {})
    this.player = response.player
    return response
  }

  async ensureMyCard(): Promise<PublicCard> {
    const response = await api<MyCardResponse>('POST', '/api/card', this.token, {})
    this.player = response.player
    return response.card
  }

  async rotateMyCard(): Promise<PublicCard> {
    const response = await api<MyCardResponse>('POST', '/api/card/rotate', this.token, {})
    this.player = response.player
    return response.card
  }

  async setCardPaused(paused: boolean): Promise<void> {
    await this.post('/api/card/pause', { paused })
  }

  async ackCardDefense(seen: { challenges: number; holds: number; coins: number }): Promise<void> {
    await this.post('/api/card/defense/ack', seen)
  }

  async unblockAllCards(): Promise<void> {
    await this.post('/api/card/unblock-all', {})
  }

  async getCard(cardId: string): Promise<PublicCard> {
    return (await api<CardResponse>('GET', `/api/cards/${cardId}`, this.token)).card
  }

  async reportCard(cardId: string, reason: ReportReason): Promise<void> {
    await api<{ ok: boolean }>('POST', `/api/cards/${cardId}/report`, this.token, { reason })
  }

  async blockCard(cardId: string): Promise<void> {
    await this.post(`/api/cards/${cardId}/block`, {})
  }

  async scanCardForFriend(cardId: string): Promise<FriendScanResponse['status']> {
    const response = await api<FriendScanResponse>('POST', `/api/cards/${cardId}/friend`, this.token, {})
    this.player = response.player
    return response.status
  }

  async getFriends(tab: FriendStatus = 'friend', page = 0, pageSize = 10): Promise<FriendsResponse> {
    return api<FriendsResponse>('GET', `/api/friends?tab=${tab}&page=${page}&pageSize=${pageSize}`, this.token)
  }

  async removeFriend(handle: string): Promise<void> {
    await this.post(`/api/friends/${handle}/remove`, {})
  }

  async setAcceptInvites(acceptInvites: boolean): Promise<void> {
    await this.post('/api/friends/settings', { acceptInvites })
  }

  getRoutes(): Promise<RoutesResponse> {
    return api<RoutesResponse>('GET', '/api/routes', this.token)
  }

  async getFestival(): Promise<FestivalResponse['festival']> {
    const { festival } = await api<FestivalResponse>('GET', '/api/festival', this.token)
    this.festivalId = festival?.id ?? null
    return festival
  }

  async getRaid(): Promise<PublicRaidStatus> {
    return (await api<RaidResponse>('GET', '/api/raid', this.token)).raid
  }

  async claimRaid(): Promise<RaidClaimResponse> {
    const response = await api<RaidClaimResponse>('POST', '/api/raid/claim', this.token, {})
    this.player = response.player
    return response
  }

  async getSeason(): Promise<PublicSeasonStatus> {
    return (await api<SeasonResponse>('GET', '/api/season', this.token)).season
  }

  async claimSeason(): Promise<SeasonClaimResponse> {
    const response = await api<SeasonClaimResponse>('POST', '/api/season/claim', this.token, {})
    this.player = response.player
    return response
  }

  inviteFriend(handle: string): boolean {
    return this.send({ type: 'friend.invite', handle })
  }

  acceptFriendInvite(inviteId: string): boolean {
    return this.send({ type: 'friend.inviteAccept', inviteId })
  }

  declineFriendInvite(inviteId: string): boolean {
    return this.send({ type: 'friend.inviteDecline', inviteId })
  }

  takeIncomingInvite() {
    const invite = this.incomingInvite
    this.incomingInvite = null
    return invite
  }

  sendEmote(battleId: string, emote: EmoteId): boolean {
    return this.send({ type: 'battle.emote', battleId, emote })
  }

  private connect() {
    this.link?.close()
    this.link = new Link(
      this.token!,
      (message) => this.receive(message),
      (state) => {
        this.linkState = state
        if (state === 'online') return
        this.pendingStart?.fail('network')
        // The server drops a waiting player with the socket.
        const wasMatching = this.lobby.waiting !== null || this.lobby.offered
        this.lobby = { waiting: null, offered: false }
        if (wasMatching) this.onLobby('network')
      },
    )
  }

  clearBattleSource() {
    this.battleSource = null
    sessionStorage.removeItem(BATTLE_SOURCE_KEY)
  }

  /** Resolves once the server has opened the battle; its first state is then queued. */
  startBattle(source: BattleSource): Promise<void> {
    if (this.inBattle) return Promise.reject(new ApiError('busy'))
    this.battleRegion = source.type === 'grass' ? (source.region ?? null) : source.type === 'trainer' ? TRAINERS[source.id].region : null
    this.battleSource = source.type
    sessionStorage.setItem(BATTLE_SOURCE_KEY, source.type)
    this.battleMode = source.type === 'card' || source.type === 'friend' ? 'clone' : source.type === 'raid' ? 'raid' : 'pve'
    this.battle.clear()
    return new Promise((done, fail) => {
      this.pendingStart = {
        done: () => {
          this.pendingStart = null
          done()
        },
        fail: (code) => {
          this.pendingStart = null
          this.inBattle = false
          this.battleMode = null
          this.clearBattleSource()
          fail(new ApiError(code))
        },
      }
      this.inBattle = true
      if (!this.link?.send({ type: 'battle.start', source })) this.pendingStart.fail('network')
    })
  }

  send(message: Parameters<Link['send']>[0]) {
    return this.link?.send(message) ?? false
  }

  /** Opens the battle scene for a battle no screen asked for: a match, or one still running after a reload. */
  onBattleFound: () => void = () => {}

  private enterBattle() {
    this.battle.clear()
    this.inBattle = true
    this.lobby = { waiting: null, offered: false }
    this.onBattleFound()
  }

  private receive(message: ServerMessage) {
    switch (message.type) {
      case 'ready':
        this.player = message.player
        if (message.battleId && !this.inBattle) this.enterBattle()
        else if (!message.battleId && this.inBattle) {
          // The server restarted or voided the battle while we were away.
          if (this.pendingStart) this.pendingStart.fail('network')
          else {
            this.inBattle = false
            this.battleMode = null
            this.battle.push({ type: 'abort', notice: 'battleLost' })
          }
        }
        return
      case 'battle.state':
      case 'battle.turn':
        if (!this.inBattle) this.enterBattle()
        this.battleMode = message.view.kind === 'pvp' ? (message.view.clone ? 'clone' : 'pvp') : message.view.kind === 'raid' ? 'raid' : 'pve'
        this.battle.push({ ...message, at: performance.now() })
        this.pendingStart?.done()
        return
      case 'battle.end':
        this.player = message.player
        // With no battle on screen, this is the result of a match that ended while we were away.
        if (!this.inBattle) {
          if (message.result === 'win' || message.result === 'lose' || message.result === 'draw') this.notice = MISSED[message.result]
          return
        }
        this.inBattle = false
        this.battleMode = null
        this.battle.push(message)
        return
      case 'pvp.waiting':
        this.lobby = {
          ...this.lobby,
          waiting: { code: message.code, ...(message.mode ? { mode: message.mode } : {}), startedAt: performance.now() },
        }
        return this.onLobby()
      case 'pvp.cancelled':
        this.lobby = { waiting: null, offered: false }
        return this.onLobby()
      case 'pvp.offer':
        this.lobby = { ...this.lobby, offered: true }
        return this.onLobby()
      case 'battle.emote':
        return this.onEmote(message.side, message.emote)
      case 'friend.invite':
        this.incomingInvite = {
          inviteId: message.inviteId,
          fromName: message.fromName,
          fallbackCode: message.fallbackCode,
          expiresAt: performance.now() + message.ttlMs,
        }
        return this.onInvite()
      case 'friend.inviteExpired':
        if (this.incomingInvite?.inviteId === message.inviteId) this.incomingInvite = null
        return
      case 'error':
        if (this.pendingStart) return this.pendingStart.fail(message.code)
        if (!this.inBattle) {
          if (
            message.code === 'foe_left' ||
            message.code === 'server_error' ||
            message.code === 'invite_no_reply' ||
            message.code === 'season_party_invalid'
          ) {
            this.lobby = { waiting: null, offered: false }
          }
          return this.onLobby(message.code, message.monsters)
        }
        // The server closes the room when saving fails, so no battle.end will ever follow.
        if (message.code === 'server_error' || message.code === 'not_in_battle') {
          this.inBattle = false
          this.battleMode = null
          this.battle.push({ type: 'abort', notice: message.code === 'server_error' ? 'saveFailed' : 'battleLost' })
        } else this.battle.push({ type: 'rejected', code: message.code })
        return
    }
  }
}

export const app = new App()
