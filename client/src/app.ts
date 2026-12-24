import type Phaser from 'phaser'
import {
  LANGUAGES,
  type BattleSource,
  type CreatePlayerResponse,
  type DexClaimResponse,
  type ErrorCode,
  type Language,
  type PlayerResponse,
  type PublicPlayer,
  type ServerMessage,
  type StarterId,
} from '@qrm/shared'
import { setLanguage } from './i18n.ts'
import { ApiError, Link, api, type LinkState } from './net.ts'

const TOKEN_KEY = 'qrm.token'
const LANGUAGE_KEY = 'qrm.lang'

export type Notice = 'battleLost' | 'saveFailed' | 'missedWin' | 'missedLose' | 'missedDraw'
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
  waiting: { code: string | null } | null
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

class App {
  game!: Phaser.Game
  player: PublicPlayer | null = null
  token: string | null = localStorage.getItem(TOKEN_KEY)
  linkState: LinkState = 'online'
  readonly battle = new Queue<BattleMessage>()
  private link: Link | null = null
  /** Set while a battle is being requested or played. */
  inBattle = false
  private pendingStart: { done: () => void; fail: (code: ErrorCode | 'network') => void } | null = null
  /** Shown by the town the next time it opens. */
  notice: Notice | null = null
  lobby: Lobby = { waiting: null, offered: false }
  /** The screen showing `lobby`. Called when it changes, with the reason when something failed. */
  onLobby: (problem?: ErrorCode | 'network') => void = () => {}
  /** Room code from a share link, kept until it is joined, even across the intro or a reload. */
  invite: string | null = sessionStorage.getItem(INVITE_KEY)

  constructor() {
    const stored = localStorage.getItem(LANGUAGE_KEY) as Language | null
    setLanguage(stored && LANGUAGES.includes(stored) ? stored : 'zh-TW')

    const url = new URL(location.href)
    const room = url.searchParams.get('room')?.trim().toUpperCase()
    if (room === undefined) return
    if (/^[A-Z0-9]{5}$/.test(room)) {
      this.invite = room
      sessionStorage.setItem(INVITE_KEY, room)
    }
    // A later reload must not try the same room again.
    url.searchParams.delete('room')
    history.replaceState(null, '', url)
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

  async register(name: string, starter: StarterId) {
    const { token, player } = await api<CreatePlayerResponse>('POST', '/api/players', null, { name, starter })
    localStorage.setItem(TOKEN_KEY, token)
    this.token = token
    this.player = player
    this.connect()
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

  /** Resolves once the server has opened the battle; its first state is then queued. */
  startBattle(source: BattleSource): Promise<void> {
    if (this.inBattle) return Promise.reject(new ApiError('busy'))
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
            this.battle.push({ type: 'abort', notice: 'battleLost' })
          }
        }
        return
      case 'battle.state':
      case 'battle.turn':
        if (!this.inBattle) this.enterBattle()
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
        this.battle.push(message)
        return
      case 'pvp.waiting':
        this.lobby = { ...this.lobby, waiting: { code: message.code } }
        return this.onLobby()
      case 'pvp.cancelled':
        this.lobby = { waiting: null, offered: false }
        return this.onLobby()
      case 'pvp.offer':
        this.lobby = { ...this.lobby, offered: true }
        return this.onLobby()
      case 'error':
        if (this.pendingStart) return this.pendingStart.fail(message.code)
        if (!this.inBattle) {
          if (message.code === 'foe_left' || message.code === 'server_error') this.lobby = { waiting: null, offered: false }
          return this.onLobby(message.code)
        }
        // The server closes the room when saving fails, so no battle.end will ever follow.
        if (message.code === 'server_error' || message.code === 'not_in_battle') {
          this.inBattle = false
          this.battle.push({ type: 'abort', notice: message.code === 'server_error' ? 'saveFailed' : 'battleLost' })
        } else this.battle.push({ type: 'rejected', code: message.code })
        return
    }
  }
}

export const app = new App()
