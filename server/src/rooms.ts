import {
  abandon,
  abandonBoth,
  activeOf,
  chooseAiAction,
  defaultAction,
  legalActions,
  nextRuleOf,
  resolve,
  ruleCountdown,
  sameAction,
  statsOf,
  type Action,
  type BattleEvent,
  type BattleState,
  type BattleView,
  type EmoteId,
  type ErrorCode,
  type Fighter,
  type Rng,
  type ServerMessage,
  type Side,
} from '@qrm/shared'

export interface RoomOptions {
  id: string
  state: BattleState
  /** null is the AI. */
  players: [string, string | null]
  rng: Rng
  /** null means turns never time out. */
  turnMs: number | null
  disconnectMs: number
  /** True for AI-controlled trainer card clone battles. */
  clone?: boolean
  /** True for ranked seasonal live PvP matches. */
  season?: boolean
  /** Fallback 4-char code when a clone foe's name was filtered, so the viewer localizes it. */
  foeFallbackCode?: string
  send(playerId: string, message: ServerMessage): void
  /** Persists the outcome. Called at most once. */
  settle(state: BattleState): Promise<void>
  closed(): void
}

/** One battle, PvE or PvP. The only difference is whether the second seat is a player. */
export class BattleRoom {
  private readonly options: RoomOptions
  private state: BattleState
  private pending: [Action | null, Action | null] = [null, null]
  private turnTimer: NodeJS.Timeout | undefined
  private deadline: number | null = null
  private readonly away = new Map<Side, { timer: NodeJS.Timeout; until: number }>()
  private readonly lastEmote = new Map<Side, number>()
  private ended = false

  constructor(options: RoomOptions) {
    this.options = options
    this.state = options.state
  }

  get id() {
    return this.options.id
  }

  start() {
    this.armTurnTimer()
    for (const side of this.humans()) this.sendState(side)
  }

  submit(playerId: string, turn: number, action: Action): ErrorCode | null {
    const side = this.sideOf(playerId)
    if (side === null || this.ended) return 'not_in_battle'
    if (turn !== this.state.turn) return 'stale_turn'
    // Giving up stays possible while waiting for a slow opponent.
    if (this.pending[side] && action.type !== 'forfeit') return 'already_submitted'
    if (!legalActions(this.state, side).some((legal) => sameAction(legal, action))) {
      return (action.type === 'capsule' || action.type === 'capsulePlus') && this.state.captureBlock === 'storage_full'
        ? 'storage_full'
        : 'illegal_action'
    }
    this.pending[side] = action
    if (action.type === 'forfeit') {
      // Giving up does not wait for the opponent, whose slot still needs a legal placeholder.
      for (const other of this.humans()) this.pending[other] ??= defaultAction(this.state, other)
      this.advance()
    } else if (this.humans().every((other) => this.pending[other] || legalActions(this.state, other).length === 0)) {
      this.advance()
    } else {
      this.sendState(side)
    }
    return null
  }

  /** Broadcasts a fixed pixel sticker in live PvP, enforcing per-player cooldown server-side. */
  emote(playerId: string, emote: EmoteId, now: number, cooldownMs: number): ErrorCode | null {
    const side = this.sideOf(playerId)
    if (side === null || this.ended || this.options.players[1] === null) return 'not_in_battle'
    const previous = this.lastEmote.get(side)
    if (previous !== undefined && now - previous < cooldownMs) return 'rate_limited'
    this.lastEmote.set(side, now)
    for (const target of this.humans()) {
      this.options.send(this.options.players[target]!, { type: 'battle.emote', battleId: this.id, side, emote })
    }
    return null
  }

  disconnect(playerId: string) {
    const side = this.sideOf(playerId)
    if (side === null || this.ended || this.away.has(side)) return
    const expire = () => {
      if (this.options.players[1] === null && !this.options.clone && this.state.kind !== 'raid') {
        // An abandoned PvE battle is void: the save stays as it was before it.
        this.dispose()
        this.options.closed()
        return
      }
      if (this.options.season && this.away.size >= 2) {
        // Both players disconnected before the timer expired: end without awarding ranked rating to either side.
        this.state = abandonBoth(this.state)
      } else {
        this.state = abandon(this.state, side)
      }
      this.broadcast([])
      void this.finish()
    }
    const { disconnectMs } = this.options
    this.away.set(side, { timer: setTimeout(expire, disconnectMs), until: Date.now() + disconnectMs })
    this.tellOpponent(side)
  }

  reconnect(playerId: string) {
    const side = this.sideOf(playerId)
    if (side === null) return
    clearTimeout(this.away.get(side)?.timer)
    const wasAway = this.away.delete(side)
    this.sendState(side)
    if (wasAway) this.tellOpponent(side)
  }

  dispose() {
    this.ended = true
    clearTimeout(this.turnTimer)
    for (const { timer } of this.away.values()) clearTimeout(timer)
    this.away.clear()
  }

  private sideOf(playerId: string): Side | null {
    const index = this.options.players.indexOf(playerId)
    return index === 0 || index === 1 ? index : null
  }

  private humans(): Side[] {
    return this.options.players[1] === null ? [0] : [0, 1]
  }

  private tellOpponent(side: Side) {
    if (this.options.players[1] !== null) this.sendState(side === 0 ? 1 : 0)
  }

  private armTurnTimer() {
    const { turnMs } = this.options
    if (turnMs === null) return
    clearTimeout(this.turnTimer)
    this.deadline = Date.now() + turnMs
    this.turnTimer = setTimeout(() => {
      for (const side of this.humans()) {
        if (legalActions(this.state, side).length > 0) this.pending[side] ??= defaultAction(this.state, side)
      }
      this.advance()
    }, turnMs)
  }

  private advance() {
    const actions: [Action | null, Action | null] = [...this.pending]
    if (this.options.players[1] === null && legalActions(this.state, 1).length > 0) {
      actions[1] = chooseAiAction(this.state, 1, this.options.rng)
    }
    const { state, events } = resolve(this.state, actions, this.options.rng)
    this.state = state
    this.pending = [null, null]
    const over = state.phase.type === 'over'
    if (!over) this.armTurnTimer()
    this.broadcast(events)
    if (over) void this.finish()
  }

  private async finish() {
    if (this.ended) return
    this.dispose()
    try {
      await this.options.settle(this.state)
    } catch (error) {
      console.error('failed to save battle result', this.id, error)
      for (const side of this.humans()) this.options.send(this.options.players[side]!, { type: 'error', code: 'server_error' })
    } finally {
      this.options.closed()
    }
  }

  private broadcast(events: BattleEvent[]) {
    for (const side of this.humans()) {
      this.options.send(this.options.players[side]!, { type: 'battle.turn', events, view: this.view(side) })
    }
  }

  private sendState(side: Side) {
    this.options.send(this.options.players[side]!, { type: 'battle.state', view: this.view(side) })
  }

  /** Only what this side is allowed to know: nothing about the foe's bench or choice. */
  private view(side: Side): BattleView {
    const you = this.state.teams[side]
    const foe = this.state.teams[side === 0 ? 1 : 0]
    const withMax = (fighter: Fighter) => ({ ...fighter, maxHp: fighter.maxHp ?? statsOf(fighter.genome, fighter.level).hp })
    const foeActive = activeOf(foe)
    const { genome, level, nickname, hp, ailment, buff } = foeActive
    const foeMaxHp = foeActive.maxHp ?? statsOf(genome, level).hp
    const gone = this.away.get(side === 0 ? 1 : 0)
    return {
      battleId: this.id,
      kind: this.state.kind,
      ...(this.options.clone ? { clone: true } : {}),
      ...(this.options.season ? { season: true } : {}),
      side,
      turn: this.state.turn,
      ...(this.state.maxRounds !== undefined ? { round: this.state.rounds, maxRounds: this.state.maxRounds } : {}),
      phase: this.state.phase.type,
      you: { name: you.name, active: you.active, party: you.members.map(withMax), items: you.items },
      foe: {
        name: foe.name,
        ...(side === 0 && this.options.foeFallbackCode ? { fallbackCode: this.options.foeFallbackCode } : {}),
        active: { genome, level, ...(nickname ? { nickname } : {}), hp, maxHp: foeMaxHp, ailment: ailment?.kind ?? null, buff: buff?.kind ?? null },
        size: foe.members.length,
        standing: foe.members.filter((member) => member.hp > 0).length,
      },
      actions: this.pending[side] ? [] : legalActions(this.state, side),
      captureBlock: this.state.captureBlock,
      cookieTurns: this.state.cookieTurns ?? 0,
      cookiesUsed: this.state.cookiesUsed ?? 0,
      ...(this.state.sureCapture ? { sureCapture: true } : {}),
      ...(this.state.scanMisses ? { scanMisses: this.state.scanMisses } : {}),
      rule: this.state.rule,
      ruleNext: nextRuleOf(this.state),
      ruleIn: ruleCountdown(this.state),
      submitted: this.pending[side] !== null,
      timeLeft: this.deadline === null ? null : Math.max(0, this.deadline - Date.now()),
      foeAway: gone && this.options.players[1] !== null ? Math.max(0, gone.until - Date.now()) : null,
    }
  }
}
