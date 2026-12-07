import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { Db, Tx } from '../../db/connection'
import { orders } from '../../db/schema'
import { incrementCustomerOrderCount } from './store'

export async function expirePendingOrder(tx: Tx, id: string) {
  const [expired] = await tx
    .update(orders)
    .set({ status: 'expired', paymentStatus: 'expired' })
    .where(
      and(
        eq(orders.id, id),
        eq(orders.paymentStatus, 'pending'),
        sql`${orders.expiresAt} <= clock_timestamp()`,
      ),
    )
    .returning({ customerId: orders.customerId })

  if (expired)
    await incrementCustomerOrderCount(
      tx,
      expired.customerId,
      'abandonedOrdersCount',
    )
}

export function expireDueOrders(db: Db, limit = 100) {
  return db.transaction(async (tx) => {
    const claimedOrders = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(
        sql`${orders.paymentStatus} = 'pending' and ${orders.expiresAt} <= statement_timestamp()`,
      )
      .orderBy(asc(orders.expiresAt), asc(orders.id))
      .limit(limit)
      .for('update', { skipLocked: true })

    if (!claimedOrders.length) return 0

    const expired = await tx
      .update(orders)
      .set({ status: 'expired', paymentStatus: 'expired' })
      .where(
        inArray(
          orders.id,
          claimedOrders.map(({ id }) => id),
        ),
      )
      .returning({ customerId: orders.customerId })

    const expiredByCustomer = new Map<string, number>()
    for (const { customerId } of expired) {
      expiredByCustomer.set(
        customerId,
        (expiredByCustomer.get(customerId) ?? 0) + 1,
      )
    }

    // Concurrent batches acquire customer locks in the same order.
    for (const customerId of [...expiredByCustomer.keys()].sort()) {
      await incrementCustomerOrderCount(
        tx,
        customerId,
        'abandonedOrdersCount',
        expiredByCustomer.get(customerId),
      )
    }

    return expired.length
  })
}
