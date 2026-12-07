import { asc, eq, inArray, sql } from 'drizzle-orm'
import type { Db, Tx } from '../../db/connection'
import { orders } from '../../db/schema'
import { releaseInventory } from './inventory'
import { incrementCustomerOrderCount } from './store'

export async function expirePendingOrder(
  tx: Tx,
  lockedOrder: typeof orders.$inferSelect,
) {
  await tx
    .update(orders)
    .set({ status: 'expired', inventoryReserved: false })
    .where(eq(orders.id, lockedOrder.id))

  if (lockedOrder.inventoryReserved)
    await releaseInventory(tx, lockedOrder.items)
  await incrementCustomerOrderCount(
    tx,
    lockedOrder.customerId,
    'abandonedOrdersCount',
  )
}

export function expireDueOrders(db: Db, limit = 100) {
  return db.transaction(async (tx) => {
    const claimedOrders = await tx
      .select({
        id: orders.id,
        items: orders.items,
        reserved: orders.inventoryReserved,
      })
      .from(orders)
      .where(
        sql`${orders.status} = 'open' and ${orders.expiresAt} <= statement_timestamp()`,
      )
      .orderBy(asc(orders.expiresAt), asc(orders.id))
      .limit(limit)
      .for('update', { skipLocked: true })

    if (!claimedOrders.length) return 0

    const expired = await tx
      .update(orders)
      .set({ status: 'expired', inventoryReserved: false })
      .where(
        inArray(
          orders.id,
          claimedOrders.map(({ id }) => id),
        ),
      )
      .returning({ customerId: orders.customerId })

    await releaseInventory(
      tx,
      claimedOrders.flatMap((order) => (order.reserved ? order.items : [])),
    )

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
