import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const env = { ...process.env }
const container = `fena-test-${randomUUID()}`
const password = randomUUID()
let started = false

function docker(args, options) {
  return execFileSync('docker', args, { encoding: 'utf8', ...options }).trim()
}

async function prepareDatabase() {
  docker(
    [
      'run',
      '--detach',
      '--rm',
      '--name',
      container,
      '--publish',
      '127.0.0.1::5432',
      '--env',
      'POSTGRES_DB=fena_orders_test',
      '--env',
      'POSTGRES_USER=fena',
      '--env',
      `POSTGRES_PASSWORD=${password}`,
      'postgres:17-alpine',
    ],
    { timeout: 180_000 },
  )
  started = true

  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      docker(
        [
          'exec',
          container,
          'pg_isready',
          '-h',
          '127.0.0.1',
          '-U',
          'fena',
          '-d',
          'fena_orders_test',
        ],
        { stdio: 'pipe' },
      )
      const port = docker(['port', container, '5432/tcp']).split(':').at(-1)
      return `postgres://fena:${password}@127.0.0.1:${port}/fena_orders_test`
    } catch {
      await delay(500)
    }
  }
  throw new Error('The test PostgreSQL container did not become ready.')
}

try {
  env.TEST_DATABASE_URL ||= await prepareDatabase()
  const child = spawn(
    process.execPath,
    ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)],
    {
      env,
      stdio: 'inherit',
    },
  )
  const stop = () => child.kill()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  process.exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', (code) => resolve(code ?? 1))
  })
  process.removeListener('SIGINT', stop)
  process.removeListener('SIGTERM', stop)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  if (started) docker(['stop', container], { timeout: 20_000 })
}
