import type { ClientMessage, ErrorCode, ServerMessage } from '@qrm/shared'

export class ApiError extends Error {
  readonly code: ErrorCode | 'network'
  constructor(code: ErrorCode | 'network') {
    super(code)
    this.code = code
  }
}

export async function api<T>(method: 'GET' | 'POST', path: string, token: string | null, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new ApiError('network')
  }
  const json = await response.json().catch(() => null)
  if (!response.ok || !json) throw new ApiError((json as { error?: ErrorCode } | null)?.error ?? 'network')
  return json as T
}

export type LinkState = 'online' | 'offline' | 'replaced'

/** The game socket. Reconnects by itself until another tab or device takes over. */
export class Link {
  private socket: WebSocket | null = null
  private delay = 500
  private retry: number | undefined
  private replaced = false
  private readonly token: string
  private readonly onMessage: (message: ServerMessage) => void
  private readonly onState: (state: LinkState) => void

  constructor(token: string, onMessage: (message: ServerMessage) => void, onState: (state: LinkState) => void) {
    this.token = token
    this.onMessage = onMessage
    this.onState = onState
    // A dead network leaves the socket looking open for minutes, so follow the browser's own signal.
    window.addEventListener('offline', this.drop)
    window.addEventListener('online', this.resume)
    this.open()
  }

  private readonly drop = () => {
    const socket = this.socket
    if (!socket || this.replaced) return
    this.socket = null
    window.clearTimeout(this.retry)
    socket.onmessage = null
    socket.close()
    this.onState('offline')
  }

  private readonly resume = () => {
    if (this.replaced || this.socket?.readyState === WebSocket.OPEN) return
    window.clearTimeout(this.retry)
    this.delay = 500
    this.open()
  }

  private open() {
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
    this.socket = socket
    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'auth', token: this.token } satisfies ClientMessage))
    }
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as ServerMessage
      if (message.type === 'ready') {
        this.delay = 500
        this.onState('online')
      }
      this.onMessage(message)
    }
    socket.onclose = (event) => {
      if (this.socket !== socket) return
      if (event.code === 4000) {
        this.replaced = true
        return this.onState('replaced')
      }
      this.onState('offline')
      this.retry = window.setTimeout(() => this.open(), this.delay)
      this.delay = Math.min(this.delay * 2, 5000)
    }
  }

  /** False when the message could not be sent. */
  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(message))
    return true
  }

  close() {
    window.removeEventListener('offline', this.drop)
    window.removeEventListener('online', this.resume)
    window.clearTimeout(this.retry)
    const socket = this.socket
    this.socket = null
    socket?.close()
  }
}
