import type Phaser from 'phaser'
import {
  LANGUAGES,
  type BattleSource,
  type CreatePlayerResponse,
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

export type Notice = 'battleLost' | 'saveFailed'

/** Messages that drive the battle scene, consumed in order. */
export type BattleMessage = Extract<ServerMessage, { type: `battle.${string}` }> | { type: 'abort'; notice: Notice } | { type: 'rejected'; code: ErrorCode }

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

  constructor() {
    const stored = localStorage.getItem(LANGUAGE_KEY) as Language | null
    setLanguage(stored && LANGUAGES.includes(stored) ? stored : 'zh-TW')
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

  private connect() {
    this.link?.close()
    this.link = new Link(
      this.token!,
      (message) => this.receive(message),
      (state) => {
        this.linkState = state
        if (state !== 'online') this.pendingStart?.fail('network')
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

  /** Opens the battle scene when the server says one is running, for instance after a reload. */
  onResumeBattle: () => void = () => {}

  private receive(message: ServerMessage) {
    switch (message.type) {
      case 'ready':
        this.player = message.player
        if (message.battleId && !this.inBattle) {
          this.battle.clear()
          this.inBattle = true
          this.onResumeBattle()
        } else if (!message.battleId && this.inBattle) {
          // The server restarted or voided the battle while we were away.
          if (this.pendingStart) this.pendingStart.fail('network')
          else this.battle.push({ type: 'abort', notice: 'battleLost' })
        }
        return
      case 'battle.state':
      case 'battle.turn':
        this.battle.push(message)
        this.pendingStart?.done()
        return
      case 'battle.end':
        this.player = message.player
        this.battle.push(message)
        return
      case 'error':
        if (this.pendingStart) return this.pendingStart.fail(message.code)
        if (!this.inBattle) return
        // The server closes the room when saving fails, so no battle.end will ever follow.
        if (message.code === 'server_error' || message.code === 'not_in_battle') {
          this.battle.push({ type: 'abort', notice: message.code === 'server_error' ? 'saveFailed' : 'battleLost' })
        } else this.battle.push({ type: 'rejected', code: message.code })
        return
    }
  }
}

export const app = new App()
