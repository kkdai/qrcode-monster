import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Config } from './config.ts'
import { createHttp } from './http.ts'
import { Hub } from './hub.ts'
import { FileStore } from './store/file.ts'
import { FirestoreStore } from './store/firestore.ts'
import type { Store } from './store/types.ts'
import { attachWebSocket } from './ws.ts'

export async function startServer(config: Config, store: Store = openStore(config)) {
  const hub = new Hub(config, store)
  const server = createServer(createHttp(config, store, hub))
  const closeSockets = attachWebSocket(server, config, store, hub)
  await new Promise<void>((done) => server.listen(config.port, done))
  return {
    port: (server.address() as AddressInfo).port,
    async close() {
      hub.close()
      closeSockets()
      server.closeAllConnections()
      await new Promise((done) => server.close(done))
    },
  }
}

function openStore(config: Config): Store {
  return config.firestoreDatabase ? FirestoreStore.open(config.firestoreDatabase) : new FileStore(config.dataDir)
}
