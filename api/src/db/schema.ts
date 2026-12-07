import { sql } from 'drizzle-orm'
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import type { OrderItem } from '../orders/domain/orderItem'

export const country = pgEnum('country', ['GB', 'IE'])
export const currency = pgEnum('currency', ['GBP', 'EUR'])
export const category = pgEnum('category', ['furniture', 'electronics'])

export const orderStatus = pgEnum('order_status', [
  'open',
  'paid',
  'expired',
  'refunded',
])
export const paymentOutcome = pgEnum('payment_outcome', ['success', 'failure'])

export const customers = pgTable('customers', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  deliveryCountry: country().notNull(),
  orderCurrency: currency().notNull(),
  completedOrdersCount: integer().notNull().default(0),
  abandonedOrdersCount: integer().notNull().default(0),
})

export const products = pgTable('products', {
  id: text().primaryKey(),
  name: text().notNull(),
  shortDescription: text().notNull(),
  inStock: integer().notNull(),
  allowSellingWhenOutOfStock: boolean().notNull().default(false),
  category: category(),
  gbpMinor: integer(),
  eurMinor: integer(),
})

export const coupons = pgTable(
  'coupons',
  {
    customerId: text()
      .notNull()
      .references(() => customers.id),
    code: text().notNull(),
    expired: boolean().notNull().default(false),
    discountPercentage: integer().notNull(),
    category: category(),
  },
  (table) => [unique().on(table.customerId, table.code)],
)

export const orders = pgTable(
  'orders',
  {
    id: uuid().primaryKey().defaultRandom(),
    customerId: text()
      .notNull()
      .references(() => customers.id),
    email: text().notNull(),
    deliveryCountry: country().notNull(),
    currency: currency().notNull(),
    couponCode: text(),
    status: orderStatus().notNull().default('open'),
    inventoryReserved: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    paidAt: timestamp({ withTimezone: true }),
    refundedAt: timestamp({ withTimezone: true }),
    subtotalMinor: integer().notNull(),
    discountMinor: integer().notNull(),
    vatMinor: integer().notNull(),
    totalMinor: integer().notNull(),
    items: jsonb().$type<OrderItem[]>().notNull(),
  },
  (table) => [
    index('orders_email_history_idx').on(
      table.email,
      table.createdAt,
      table.id,
    ),
    index('orders_pending_expiry_idx')
      .on(table.expiresAt, table.id)
      .where(sql`${table.status} = 'open'`),
  ],
)

export const confirmationDeliveries = pgTable('confirmation_deliveries', {
  orderId: uuid()
    .primaryKey()
    .references(() => orders.id),
  recipient: text().notNull(),
  body: text().notNull(),
  sentAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})

export const paymentAttempts = pgTable(
  'payment_attempts',
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id),
    outcome: paymentOutcome().notNull(),
    attemptedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('payment_attempts_order_idx').on(
      table.orderId,
      table.attemptedAt,
      table.id,
    ),
  ],
)

export const idempotencyKeys = pgTable('idempotency_keys', {
  key: text().primaryKey(),
  fingerprint: text().notNull(),
  response: jsonb().notNull(),
})
