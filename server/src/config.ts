import { fileURLToPath } from 'node:url'

export interface Config {
  port: number
  dataDir: string
  /** When set, saves go to this Firestore database instead of local files. */
  firestoreDatabase: string | null
  /** Built client to serve, or null in development where Vite serves it. */
  clientDir: string | null
  /** Trust the last X-Forwarded-For hop, which Cloud Run appends. */
  trustProxy: boolean
  pvpTurnMs: number
  pvpDisconnectMs: number
  pveDisconnectMs: number
  authMs: number
  pingMs: number
  createPerHour: number
  restorePerHour: number
  cardLookupPerMinute: number
  cardChallengePerHour: number
  cardReportPerHour: number
  friendListPerMinute: number
  friendInvitePerMinute: number
  friendInviteExpireMs: number
  emoteCooldownMs: number
  requestsPerMinute: number
  wsMessagesPerSecond: number
  wsConnectionsPerIp: number
  statsFlushMs: number
  raidFlushMs: number
  eventStartPerHour: number
  /** `kid:base64url` Ed25519 public keys separated by commas; `kid:key:off` retires one. */
  eventPublicKeys: string
  /** Other addresses of this same service, whose card, event and backup QR codes count as ours. */
  officialOrigins: string[]
  /** Fixes every random roll. For tests only. */
  seed: number | null
  now: () => number
}

const fromRoot = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url))

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const number = (name: string, fallback: number) => {
    const value = Number(env[name] ?? fallback)
    if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a non-negative number`)
    return value
  }
  const production = env.NODE_ENV === 'production'
  // Tests move the clock to a festival; a production server never does.
  const testStart = !production && env.TEST_NOW ? Date.parse(env.TEST_NOW) - Date.now() : 0
  if (Number.isNaN(testStart)) throw new Error('TEST_NOW must be an ISO 8601 time')
  return {
    port: number('PORT', 8080),
    dataDir: env.DATA_DIR ?? fromRoot('data'),
    firestoreDatabase: env.FIRESTORE_DATABASE || null,
    clientDir: production || env.SERVE_CLIENT ? fromRoot('client/dist') : null,
    trustProxy: production,
    pvpTurnMs: number('PVP_TURN_MS', 30_000),
    pvpDisconnectMs: number('PVP_DISCONNECT_MS', 30_000),
    pveDisconnectMs: number('PVE_DISCONNECT_MS', 300_000),
    authMs: number('AUTH_MS', 10_000),
    pingMs: number('PING_MS', 15_000),
    createPerHour: number('CREATE_PER_HOUR', 20),
    restorePerHour: number('RESTORE_PER_HOUR', 30),
    cardLookupPerMinute: number('CARD_LOOKUP_PER_MINUTE', 30),
    cardChallengePerHour: number('CARD_CHALLENGE_PER_HOUR', 60),
    cardReportPerHour: number('CARD_REPORT_PER_HOUR', 10),
    friendListPerMinute: number('FRIEND_LIST_PER_MINUTE', 30),
    friendInvitePerMinute: number('FRIEND_INVITE_PER_MINUTE', 5),
    friendInviteExpireMs: number('FRIEND_INVITE_EXPIRE_MS', 60_000),
    emoteCooldownMs: number('EMOTE_COOLDOWN_MS', 3_000),
    requestsPerMinute: number('REQUESTS_PER_MINUTE', 300),
    wsMessagesPerSecond: number('WS_MESSAGES_PER_SECOND', 20),
    wsConnectionsPerIp: number('WS_CONNECTIONS_PER_IP', 50),
    statsFlushMs: number('STATS_FLUSH_MS', 60_000),
    raidFlushMs: number('RAID_FLUSH_MS', 5_000),
    eventStartPerHour: number('EVENT_START_PER_HOUR', 30),
    eventPublicKeys: env.EVENT_PUBLIC_KEYS ?? '',
    officialOrigins: (env.OFFICIAL_ORIGINS ?? '').split(',').map((entry) => entry.trim()).filter(Boolean).map((entry) => new URL(entry).origin),
    seed: env.RNG_SEED ? number('RNG_SEED', 0) : null,
    now: testStart ? () => Date.now() + testStart : Date.now,
  }
}
