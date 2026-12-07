import { eq } from 'drizzle-orm'
import { databaseTime, type Db } from '../../db/connection'
import { orders } from '../../db/schema'
import type { OrderQueue } from '../../queue/orderJobs'
import { OrderError } from '../domain/error'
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
) {
  const result = await db.transaction(async (tx) => {
    const order = await lockOrder(tx, id)

    if (order.paymentStatus !== 'pending') {
      throw new OrderError('Order can no longer be paid.', 409)
    }

    const expire = async () => {
      await expirePendingOrder(tx, id)
      return null
    }

    if ((await databaseTime(tx)) >= order.expiresAt) return expire()

    if (outcome === 'failure') return { outcome, order: presentOrder(order) }

    const lockedProducts = await lockInventory(
      tx,
      order.items.map((item) => item.productId),
    )

    const paidAt = await databaseTime(tx)
    if (paidAt >= order.expiresAt) return expire()

    await consumeInventory(tx, order.items, lockedProducts)

    const [paid] = await tx
      .update(orders)
      .set({ status: 'paid', paymentStatus: 'paid', paidAt })
      .where(eq(orders.id, id))
      .returning()

    await incrementCustomerOrderCount(
      tx,
      paid.customerId,
      'completedOrdersCount',
    )
    await queue.scheduleConfirmation(tx, id)

    return { outcome, order: presentOrder(paid) }
  })

  if (!result) {
    throw new OrderError('The payment window expired.', 409)
  }

  return result
}
