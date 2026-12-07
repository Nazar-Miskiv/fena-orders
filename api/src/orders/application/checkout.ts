import { and, eq, inArray } from 'drizzle-orm'
import { databaseTime, type Db, type Tx } from '../../db/connection'
import { coupons, customers, orders, products } from '../../db/schema'
import { calculateOrder, normalizeItems } from '../domain/pricing'
import { OrderError } from '../domain/error'
import type { RequestedItem } from '../domain/orderItem'
import { consumeInventory, lockInventory } from '../persistence/inventory'
import { idempotent } from './idempotency'
import { presentOrder } from './presenter'

export type Checkout = {
  email: string
  couponCode?: string
  items: RequestedItem[]
}

async function prepareCheckout(db: Db | Tx, input: Checkout) {
  const email = input.email.trim().toLowerCase()

  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.email, email))

  if (!customer) {
    throw new OrderError('No customer exists for this email.', 404)
  }

  const quantities = normalizeItems(input.items)

  const couponCode = input.couponCode?.trim().toUpperCase() || null

  const [coupon] = couponCode
    ? await db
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

  return { customer, couponCode, coupon, quantities }
}

export async function quoteOrder(db: Db, input: Checkout) {
  const { customer, quantities, coupon } = await prepareCheckout(db, input)
  const catalog = await db
    .select()
    .from(products)
    .where(inArray(products.id, [...quantities.keys()]))
  const pricing = calculateOrder(quantities, catalog, customer, coupon)
  return { currency: customer.orderCurrency, ...pricing }
}

export function createOrder(db: Db, input: Checkout, key?: string) {
  return idempotent(db, key, 'create-order', input, async (tx) => {
    const { customer, couponCode, coupon, quantities } = await prepareCheckout(
      tx,
      input,
    )
    const catalog = await lockInventory(tx, [...quantities.keys()])
    const pricing = calculateOrder(quantities, catalog, customer, coupon)
    await consumeInventory(tx, pricing.items, catalog)
    const createdAt = await databaseTime(tx)
    const expiresAt = new Date(createdAt.getTime() + 10 * 60_000)

    const [order] = await tx
      .insert(orders)
      .values({
        customerId: customer.id,
        email: customer.email,
        deliveryCountry: customer.deliveryCountry,
        currency: customer.orderCurrency,
        couponCode,
        createdAt,
        expiresAt,
        inventoryReserved: true,
        ...pricing,
      })
      .returning()

    return presentOrder(order)
  })
}
