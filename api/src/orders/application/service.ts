import type { Db } from '../../db/connection'
import type { OrderQueue } from '../../queue/orderJobs'
import { createOrder, quoteOrder, type Checkout } from './checkout'
import { payOrder, type PaymentOutcome } from './payment'
import { presentOrder } from './presenter'
import { refundOrder } from './refund'
import { findOrder, listOrders } from '../persistence/store'

export function orderService(db: Db, queue: OrderQueue) {
  return {
    list: async (email: string, limit: number, cursor?: string) => {
      const { rows, nextCursor } = await listOrders(db, email, limit, cursor)
      return { orders: rows.map(presentOrder), nextCursor }
    },
    details: async (id: string) => {
      const { order, confirmation, lastPaymentAttempt } = await findOrder(
        db,
        id,
      )
      return { ...presentOrder(order), confirmation, lastPaymentAttempt }
    },

    quote: (input: Checkout) => quoteOrder(db, input),
    create: (input: Checkout, key?: string) => createOrder(db, input, key),
    pay: (id: string, outcome: PaymentOutcome, key?: string) =>
      payOrder(db, queue, id, outcome, key),
    refund: (id: string) => refundOrder(db, id),
  }
}
