import { connect } from './db/connection'
import { connectQueue, startQueues } from './queue/runtime'
import { startExpirySweep } from './orders/application/expirySweep'
import { registerConfirmationWorker } from './queue/workers'

const { db, pool } = connect()
const boss = connectQueue()
await startQueues(boss)
await registerConfirmationWorker(db, boss)
const stopExpirySweep = startExpirySweep(db)
console.log('Order worker ready')

let shutdown: Promise<void> | undefined
const stop = () => {
  shutdown ??= Promise.all([stopExpirySweep(), boss.stop()])
    .then(() => pool.end())
    .catch((error: unknown) => {
      console.error('Order worker shutdown failed:', error)
      process.exitCode = 1
    })
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
