import { startServer } from './app.ts'
import { loadConfig } from './config.ts'

const config = loadConfig(process.env)
const server = await startServer(config)
console.log(`listening on ${server.port} (${config.firestoreDatabase ? 'firestore' : 'file'} store)`)

// Cloud Run sends SIGTERM before stopping an instance.
process.once('SIGTERM', () => {
  void server.close()
  // Exiting at once would cut off saves still being written, so this only fires if something hangs.
  setTimeout(() => process.exit(0), 8000).unref()
})
