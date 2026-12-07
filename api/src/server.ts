import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appFor } from './http/app'
import { connect } from './db/connection'
import { connectQueue, startQueues } from './queue/runtime'

const webRoot = process.argv.includes('--serve-web')
  ? fileURLToPath(new URL('../../web/dist/', import.meta.url))
  : undefined
if (webRoot && !existsSync(join(webRoot, 'index.html'))) {
  throw new Error('Run npm run build before serving the web application.')
}

const { db, pool } = connect()
const boss = connectQueue()
await startQueues(boss)

const port = Number(process.env.PORT ?? 3001)
const host = process.env.HOST ?? '127.0.0.1'
const server = appFor(db, boss, webRoot).listen(port, host, () =>
  console.log(`API listening on http://${host}:${port}`),
)

const stop = () => {
  server.close(async () => {
    await boss.stop()
    await pool.end()
  })
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
