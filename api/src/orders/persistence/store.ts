import { and, desc, eq, sql } from 'drizzle-orm'
import type { Db, Tx } from '../../db/connection'
import {
  confirmationDeliveries,
  customers,
  orders,
  paymentAttempts,
} from '../../db/schema'
import { OrderError } from '../domain/error'

export async function listOrders(
  db: Db,
  email: string,
  limit: number,
  cursor?: string,
) {
  const owner = eq(orders.email, email.trim().toLowerCase())
  const [anchor] = cursor
    ? await db
        .select({ createdAt: sql<string>`${orders.createdAt}::text` })
        .from(orders)
        .where(and(owner, eq(orders.id, cursor)))
    : []
  if (cursor && !anchor) throw new OrderError('Invalid order history cursor.')

  const rows = await db
    .select()
    .from(orders)
    .where(
      and(
        owner,
        anchor
          ? sql`(${orders.createdAt}, ${orders.id}) < (${anchor.createdAt}::timestamptz, ${cursor}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit + 1)
  return {
    rows: rows.slice(0, limit),
    nextCursor: rows.length > limit ? rows[limit - 1].id : null,
  }
}

export async function findOrder(db: Db, id: string) {
  const latestAttempt = db
    .select({
      id: paymentAttempts.id,
      outcome: paymentAttempts.outcome,
      attemptedAt: paymentAttempts.attemptedAt,
    })
    .from(paymentAttempts)
    .where(eq(paymentAttempts.orderId, orders.id))
    .orderBy(desc(paymentAttempts.attemptedAt), desc(paymentAttempts.id))
    .limit(1)
    .as('latest_attempt')

  const [result] = await db
    .select({
      order: orders,
      confirmation: { sentAt: confirmationDeliveries.sentAt },
      lastPaymentAttempt: {
        id: latestAttempt.id,
        outcome: latestAttempt.outcome,
        attemptedAt: latestAttempt.attemptedAt,
      },
    })
    .from(orders)
    .leftJoin(
      confirmationDeliveries,
      eq(confirmationDeliveries.orderId, orders.id),
    )
    .leftJoinLateral(latestAttempt, sql`true`)
    .where(eq(orders.id, id))

  if (!result) throw new OrderError('Order not found.', 404)
  return result
}

export async function lockOrder(tx: Tx, id: string) {
  const [order] = await tx
    .select()
    .from(orders)
    .where(eq(orders.id, id))
    .for('update')

  if (!order) throw new OrderError('Order not found.', 404)

  return order
}

export async function incrementCustomerOrderCount(
  tx: Tx,
  customerId: string,
  count: 'completedOrdersCount' | 'abandonedOrdersCount',
  amount = 1,
) {
  await tx
    .update(customers)
    .set({ [count]: sql`${customers[count]} + ${amount}` })
    .where(eq(customers.id, customerId))
}
