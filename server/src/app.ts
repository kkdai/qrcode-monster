import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Config } from './config.ts'
import { createHttp } from './http.ts'
import { Hub } from './hub.ts'
import { FileStore } from './store/file.ts'
import { FirestoreStore } from './store/firestore.ts'
import type { Store } from './store/types.ts'
import { attachWebSocket } from './ws.ts'

/** How long requests in flight get to finish. Cloud Run kills the instance 10 s after SIGTERM. */
const DRAIN_MS = 5000

export async function startServer(config: Config, store: Store = openStore(config)) {
  const hub = new Hub(config, store)
  const server = createServer(createHttp(config, store, hub))
  const closeSockets = attachWebSocket(server, config, store, hub)
  await new Promise<void>((done) => server.listen(config.port, done))
  return {
    port: (server.address() as AddressInfo).port,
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
    },
  }
}

function openStore(config: Config): Store {
  return config.firestoreDatabase ? FirestoreStore.open(config.firestoreDatabase) : new FileStore(config.dataDir)
}
