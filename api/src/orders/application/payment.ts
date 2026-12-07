import { eq, sql } from 'drizzle-orm'
import { databaseTime, type Db } from '../../db/connection'
import { orders, paymentAttempts } from '../../db/schema'
import type { OrderQueue } from '../../queue/orderJobs'
import { OrderError } from '../domain/error'
import { idempotent } from './idempotency'
import { presentOrder } from './presenter'
import { expirePendingOrder } from '../persistence/expiryStore'
import { consumeInventory, lockInventory } from '../persistence/inventory'
import { incrementCustomerOrderCount, lockOrder } from '../persistence/store'

export type PaymentOutcome = 'success' | 'failure'

export async function payOrder(
  db: Db,
  queue: OrderQueue,
  id: string,
  outcome: PaymentOutcome,
  key?: string,
) {
  const result = await idempotent(
    db,
    key,
    'pay-order',
    { id, outcome },
    async (tx) => {
      const order = await lockOrder(tx, id)

      if (order.status !== 'open') {
        throw new OrderError('Order can no longer be paid.', 409)
      }

      const expire = async () => {
        await expirePendingOrder(tx, order)
        return null
      }

      const requiresStockDeduction =
        outcome === 'success' && !order.inventoryReserved
      if (requiresStockDeduction && (await databaseTime(tx)) >= order.expiresAt)
        return expire()

      const legacyStock = requiresStockDeduction
        ? await lockInventory(
            tx,
            order.items.map((item) => item.productId),
          )
        : null
      const attemptedAt = await databaseTime(tx)
      if (attemptedAt >= order.expiresAt) return expire()
      if (legacyStock) await consumeInventory(tx, order.items, legacyStock)

      const [lastPaymentAttempt] = await tx
        .insert(paymentAttempts)
        .values({ orderId: id, outcome, attemptedAt: sql`clock_timestamp()` })
        .returning()

      if (outcome === 'failure') {
        return {
          outcome,
          order: { ...presentOrder(order), lastPaymentAttempt },
        }
      }

      const [paid] = await tx
        .update(orders)
        .set({ status: 'paid', inventoryReserved: false, paidAt: attemptedAt })
        .where(eq(orders.id, id))
        .returning()

      await incrementCustomerOrderCount(
        tx,
        paid.customerId,
        'completedOrdersCount',
      )
      await queue.scheduleConfirmation(tx, id)

      return { outcome, order: { ...presentOrder(paid), lastPaymentAttempt } }
    },
  )

  if (!result) {
    throw new OrderError('The payment window expired.', 409)
  }

  return result
}
