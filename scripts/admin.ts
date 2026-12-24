/**
 * Opens the organizer's page on this computer. Works on local files unless `--project` names a
 * Google Cloud project. The signing key stays in this process and is never printed.
 */
import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { loadConfig } from '../server/src/config.ts'
import { parseSigningKey } from '../server/src/events.ts'
import { FileStore } from '../server/src/store/file.ts'
import { FirestoreStore } from '../server/src/store/firestore.ts'
import { startAdmin } from './admin/server.ts'

const USAGE = `usage: npm run admin -- [--key FILE] [--origin URL] [--port N] [--project PROJECT [--database qrcode-monster]]
  --key      signing key written by \`event.ts keygen\` (or set EVENT_SIGNING_KEY)
  --origin   game address put into QR codes (required with --project; default http://localhost:8080)
  --project  edit the live data of this Google Cloud project instead of local files`

async function main() {
  const { values } = parseArgs({
    options: {
      key: { type: 'string' },
      origin: { type: 'string' },
      port: { type: 'string', default: '0' },
      project: { type: 'string' },
      database: { type: 'string', default: 'qrcode-monster' },
    },
  })
  if (values.project !== undefined && (!values.project || !values.origin)) throw new Error(USAGE)
  // FIRESTORE_DATABASE is ignored on purpose: a shell left pointing at production must not be enough.
  const config = loadConfig({ ...process.env, FIRESTORE_DATABASE: '' })
  const key = values.key ? await readFile(values.key, 'utf8') : (process.env.EVENT_SIGNING_KEY ?? '')
  const admin = await startAdmin({
    store: values.project ? FirestoreStore.open(values.database, values.project) : new FileStore(config.dataDir),
    signing: key ? parseSigningKey(key) : null,
    origin: values.origin ?? 'http://localhost:8080',
    project: values.project ?? null,
    port: Number(values.port),
  })
  console.log(values.project ? `LIVE data of project ${values.project}` : `local test data in ${config.dataDir}`)
  console.log(`open ${admin.url}`)
  console.log('stop with Ctrl-C; the link works only until then')
}

await main().catch((error: Error) => {
  console.error(error.message)
  process.exitCode = 1
})
