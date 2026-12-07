import { PgBoss } from 'pg-boss'
import { databaseUrl } from '../db/connection'
import { orderQueues } from './orderJobs'

export function connectQueue(url = databaseUrl, schema?: string) {
  const boss = new PgBoss({ connectionString: url, schema })

  boss.on('error', (error: Error) =>
    console.error('Queue error:', error.message),
  )

  return boss
}

export async function startQueues(boss: PgBoss) {
  await boss.start()

  await boss.createQueue(orderQueues.failedConfirmation, {
    retentionSeconds: 30 * 24 * 60 * 60,
  })

  const confirmationOptions = {
    deadLetter: orderQueues.failedConfirmation,
    retryLimit: 3,
    retryDelay: 2,
    retryBackoff: true,
  }

  await boss.createQueue(orderQueues.confirmation, confirmationOptions)
  await boss.updateQueue(orderQueues.confirmation, confirmationOptions)
}
