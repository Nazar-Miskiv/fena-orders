import type { Db } from '../../db/connection'
import type { OrderQueue } from '../../queue/orderJobs'
import { createOrder, type Checkout } from './checkout'
import { payOrder, type PaymentOutcome } from './payment'
import { presentOrder } from './presenter'
import { refundOrder } from './refund'
import { findOrder, listOrders } from '../persistence/store'

export function orderService(db: Db, queue: OrderQueue) {
  return {
    list: async () => (await listOrders(db)).map(presentOrder),
    details: async (id: string) => presentOrder(await findOrder(db, id)),

    create: (input: Checkout) => createOrder(db, input),
    pay: (id: string, outcome: PaymentOutcome) =>
      payOrder(db, queue, id, outcome),
    refund: (id: string) => refundOrder(db, id),
  }
}
