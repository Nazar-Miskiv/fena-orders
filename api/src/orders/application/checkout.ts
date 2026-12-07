import { and, eq, inArray } from 'drizzle-orm'
import { databaseTime, type Db } from '../../db/connection'
import { coupons, customers, orders, products } from '../../db/schema'
import { calculateOrder, normalizeItems } from '../domain/pricing'
import { OrderError } from '../domain/error'
import type { RequestedItem } from '../domain/orderItem'
import { presentOrder } from './presenter'

export type Checkout = {
  email: string
  couponCode?: string
  items: RequestedItem[]
}

export async function createOrder(db: Db, input: Checkout) {
  return db.transaction(async (tx) => {
    const email = input.email.trim().toLowerCase()

    const [customer] = await tx
      .select()
      .from(customers)
      .where(eq(customers.email, email))

    if (!customer) {
      throw new OrderError('No customer exists for this email.', 404)
    }

    const quantities = normalizeItems(input.items)

    const catalog = await tx
      .select()
      .from(products)
      .where(inArray(products.id, [...quantities.keys()]))

    const couponCode = input.couponCode?.trim().toUpperCase() || null

    const [coupon] = couponCode
      ? await tx
          .select()
          .from(coupons)
          .where(
            and(
              eq(coupons.customerId, customer.id),
              eq(coupons.code, couponCode),
            ),
          )
      : []

    if (couponCode && (!coupon || coupon.expired)) {
      throw new OrderError('Invalid or expired coupon.')
    }

    const pricing = calculateOrder(quantities, catalog, customer, coupon)

    const createdAt = await databaseTime(tx)
    const expiresAt = new Date(createdAt.getTime() + 10 * 60_000)

    const [order] = await tx
      .insert(orders)
      .values({
        customerId: customer.id,
        email,
        deliveryCountry: customer.deliveryCountry,
        currency: customer.orderCurrency,
        couponCode,
        createdAt,
        expiresAt,
        ...pricing,
      })
      .returning()

    return presentOrder(order)
  })
}
