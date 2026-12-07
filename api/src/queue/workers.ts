import { eq } from 'drizzle-orm'
import type { PgBoss } from 'pg-boss'
import type { Db } from '../db/connection'
import { orderQueues } from './orderJobs'
import { confirmationDeliveries, orders } from '../db/schema'

export async function registerConfirmationWorker(
  db: Db,
  boss: PgBoss,
  failureRate = Number(process.env.SIMULATE_EMAIL_FAILURE_RATE ?? 0),
) {
  if (!Number.isFinite(failureRate) || failureRate < 0 || failureRate > 1) {
    throw new Error('SIMULATE_EMAIL_FAILURE_RATE must be between 0 and 1.')
  }
  await boss.work<{ orderId: string }>(
    orderQueues.confirmation,
    { includeMetadata: true },
    async ([job]) => {
      const [order] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, job.data.orderId))

      if (!order?.paidAt)
        throw new Error('Confirmation requires a successful payment.')

      if (job.retryCount === 0 && Math.random() < failureRate) {
        console.log(
          `Simulated transient delivery failure for order ${order.id}`,
        )
        throw new Error('Simulated transient email failure.')
      }

      const money = (minor: number) =>
        new Intl.NumberFormat('en', {
          style: 'currency',
          currency: order.currency,
        }).format(minor / 100)

      const body = [
        `Order ${order.id}`,
        ...order.items.map(
          (item) =>
            `${item.quantity} × ${item.name}: ${money(item.totalMinor)}`,
        ),
        `Discount: ${money(order.discountMinor)}`,
        `VAT: ${money(order.vatMinor)}`,
        `Total: ${money(order.totalMinor)}`,
      ].join('\n')

      const [delivery] = await db
        .insert(confirmationDeliveries)
        .values({ orderId: order.id, recipient: order.email, body })
        .onConflictDoNothing()
        .returning()

      if (delivery)
        console.log(`Simulated confirmation delivered for order ${order.id}`)
    },
  )
}
