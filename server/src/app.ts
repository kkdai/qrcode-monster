import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Config } from './config.ts'
import { Events } from './events.ts'
import { createHttp } from './http.ts'
import { Hub } from './hub.ts'
import { RaidCoordinator } from './raid.ts'
import { SeasonSettler } from './season.ts'
import { DailyStatsTracker, type Stats } from './stats.ts'
import { FileStore } from './store/file.ts'
import { FirestoreStore } from './store/firestore.ts'
import type { Store } from './store/types.ts'
import { attachWebSocket } from './ws.ts'

/** How long requests in flight get to finish. Cloud Run kills the instance 10 s after SIGTERM. */
const DRAIN_MS = 5000
/** Upper bound on flushing buffered stats during shutdown so total close stays under 10 s. */
const STATS_CLOSE_MS = 2500

export async function startServer(config: Config, store: Store = openStore(config), stats?: Stats) {
  const tracker = stats ?? new DailyStatsTracker({ store, flushMs: config.statsFlushMs, now: config.now })
  const raid = new RaidCoordinator({ store, flushMs: config.raidFlushMs, now: config.now })
  const events = new Events(store, config.eventPublicKeys, config.now)
  const season = new SeasonSettler(store)
  const hub = new Hub(config, store, tracker, raid, events, season)
  const server = createServer(createHttp(config, store, hub, tracker, raid, events, season))
  const closeSockets = attachWebSocket(server, config, store, hub)
  await new Promise<void>((done) => server.listen(config.port, done))
  return {
    port: (server.address() as AddressInfo).port,
    stats: tracker,
    raid,
    season,
    async close() {
      // A connection still answering a request would otherwise linger for the keep-alive period afterwards.
      server.keepAliveTimeout = 1
      const closed = new Promise((done) => server.close(done))
      // Sockets drop first: hub.close() would otherwise send 4000, which tells a client not to reconnect.
      closeSockets()
      hub.close()
      const force = setTimeout(() => server.closeAllConnections(), DRAIN_MS)
      await closed
      clearTimeout(force)
      // Flush after HTTP drains so in-flight requests, raid battles, and pending season settlements persist cleanly.
      let timeout: NodeJS.Timeout | undefined
      await Promise.race([
        Promise.all([tracker.close(), raid.close(), season.close()]),
        new Promise<void>((done) => {
          timeout = setTimeout(done, STATS_CLOSE_MS)
        }),
      ])
      clearTimeout(timeout)
    },
  }
}

export function openStore(config: Config): Store {
  return config.firestoreDatabase ? FirestoreStore.open(config.firestoreDatabase) : new FileStore(config.dataDir)
}
