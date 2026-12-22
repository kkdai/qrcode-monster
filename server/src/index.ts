import { startServer } from './app.ts'
import { loadConfig } from './config.ts'

const config = loadConfig(process.env)
const server = await startServer(config)
console.log(`listening on ${server.port} (${config.firestoreDatabase ? 'firestore' : 'file'} store)`)

process.on('SIGTERM', () => {
  void server.close().then(() => process.exit(0))
})
