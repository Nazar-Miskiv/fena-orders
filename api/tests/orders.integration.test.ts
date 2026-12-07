import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import { eq, sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { payOrder } from '../src/orders/application/payment'
import { startExpirySweep } from '../src/orders/application/expirySweep'
import { expireDueOrders } from '../src/orders/persistence/expiryStore'
import { lockOrder } from '../src/orders/persistence/store'
import { createOrderQueue, orderQueues } from '../src/queue/orderJobs'
import { appFor } from '../src/http/app'
import { connect } from '../src/db/connection'
import { connectQueue, startQueues } from '../src/queue/runtime'
import { registerConfirmationWorker } from '../src/queue/workers'
import {
  confirmationDeliveries,
  coupons,
  customers,
  orders,
  products,
  paymentAttempts,
} from '../src/db/schema'

const url = process.env.TEST_DATABASE_URL

if (!url || !new URL(url).pathname.endsWith('_test')) {
  throw new Error(
    'Set TEST_DATABASE_URL to a dedicated database with a name ending in _test.',
  )
}

const { db, pool } = connect(url)
const queueSchema = 'pgboss_test_' + randomUUID().replaceAll('-', '')
const boss = connectQueue(url, queueSchema)

const email = `${randomUUID()}@example.test`
const productId = randomUUID()

let server: Server
let origin: string

beforeAll(async () => {
  await migrate(db, { migrationsFolder: './drizzle' })

  await db.insert(customers).values({
    id: email,
    email,
    name: 'Test customer',
    deliveryCountry: 'GB',
    orderCurrency: 'GBP',
  })

  await db.insert(products).values({
    id: productId,
    name: 'Test Product',
    shortDescription: 'Test',
    gbpMinor: 1000,
    inStock: 20,
  })

  await boss.start()
  await boss.createQueue(orderQueues.confirmation)
  await startQueues(boss)
  await registerConfirmationWorker(db, boss, 1)

  server = appFor(db, boss).listen(0, '127.0.0.1')
  await once(server, 'listening')

  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('Unexpected server address')

  origin = `http://127.0.0.1:${address.port}`
}, 15_000)

afterAll(async () => {
  if (server)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )

  await boss.stop()

  try {
    await db.execute(
      sql`drop schema if exists ${sql.identifier(queueSchema)} cascade`,
    )
  } finally {
    await pool.end()
  }
})

function post(path: string, body = {}, key?: string) {
  return fetch(`${origin}/api${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: JSON.stringify(body),
  })
}

async function create() {
  const response = await post('/orders', {
    email,
    items: [{ productId, quantity: 2 }],
  })

  expect(response.status).toBe(201)
  return response.json()
}

async function customerCounts() {
  const [counts] = await db
    .select({
      completedOrdersCount: customers.completedOrdersCount,
      abandonedOrdersCount: customers.abandonedOrdersCount,
    })
    .from(customers)
    .where(eq(customers.id, email))

  return counts
}

it('persists a ten-minute deadline without scheduling an expiry job', async () => {
  const order = await create()
  expect(order).toMatchObject({
    totalMinor: 2400,
    status: 'open',
  })
  expect(Date.parse(order.expiresAt) - Date.parse(order.createdAt)).toBe(
    600_000,
  )
  expect((await boss.getQueues()).map(({ name }) => name)).not.toContain(
    'expire-order',
  )
})

async function orderStatus(id: string) {
  const [row] = await db.select().from(orders).where(eq(orders.id, id))
  return row.status
}

it('expires stored orders on a later sweep independently of HTTP requests', async () => {
  const before = await customerCounts()
  const order = await create()
  await db
    .update(orders)
    .set({ expiresAt: sql`clock_timestamp() + interval '300 milliseconds'` })
    .where(eq(orders.id, order.id))
  const stop = startExpirySweep(db)
  try {
    await expect
      .poll(() => orderStatus(order.id), { timeout: 5000 })
      .toBe('expired')
    expect(await customerCounts()).toEqual({
      ...before,
      abandonedOrdersCount: before.abandonedOrdersCount + 1,
    })
  } finally {
    await stop()
  }
})

it('skips locked rows and races late payments without double-counting expiry', async () => {
  const before = await customerCounts()
  const unknown = await post('/orders', {
    email: 'unknown@example.test',
    items: [{ productId, quantity: 1 }],
  })
  expect(unknown.status).toBe(404)

  const locked = await create()
  const due = await create()
  const competing = await create()
  const future = await create()

  await db
    .update(orders)
    .set({ expiresAt: new Date('2000-01-01T00:00:00Z') })
    .where(eq(orders.id, locked.id))
  await db
    .update(orders)
    .set({ expiresAt: new Date('2000-01-02T00:00:00Z') })
    .where(eq(orders.id, due.id))
  await db
    .update(orders)
    .set({ expiresAt: new Date('2000-01-03T00:00:00Z') })
    .where(eq(orders.id, competing.id))

  await db.transaction(async (tx) => {
    await lockOrder(tx, locked.id)
    expect(await expireDueOrders(db, 1)).toBe(1)
    expect(await orderStatus(due.id)).toBe('expired')
    expect(await orderStatus(locked.id)).toBe('open')
    expect(await orderStatus(competing.id)).toBe('open')
  })

  const [payment] = await Promise.all([
    post(`/orders/${competing.id}/payment-attempts`, { outcome: 'success' }),
    expireDueOrders(db, 1),
    expireDueOrders(db, 1),
  ])
  expect(payment.status).toBe(409)
  expect(await orderStatus(locked.id)).toBe('expired')
  expect(await orderStatus(competing.id)).toBe('expired')
  expect(await orderStatus(future.id)).toBe('open')
  expect(await customerCounts()).toEqual({
    ...before,
    abandonedOrdersCount: before.abandonedOrdersCount + 3,
  })
}, 10_000)

it('retries a failed simulated confirmation and handles competing payments and refunds', async () => {
  const order = await create()
  const before = await customerCounts()

  const failed = await post(`/orders/${order.id}/payment-attempts`, {
    outcome: 'failure',
  })
  expect(await failed.json()).toMatchObject({
    outcome: 'failure',
    order: { status: 'open', lastPaymentAttempt: { outcome: 'failure' } },
  })
  const reloaded = await fetch(`${origin}/api/orders/${order.id}`)
  expect(await reloaded.json()).toMatchObject({
    status: 'open',
    lastPaymentAttempt: { outcome: 'failure', attemptedAt: expect.any(String) },
  })
  expect(await customerCounts()).toEqual(before)

  const payments = await Promise.all(
    [1, 2].map(() =>
      post(`/orders/${order.id}/payment-attempts`, { outcome: 'success' }),
    ),
  )
  expect(payments.map((response) => response.status).sort()).toEqual([200, 409])
  expect(
    await db
      .select()
      .from(confirmationDeliveries)
      .where(eq(confirmationDeliveries.orderId, order.id)),
  ).toHaveLength(0)
  await expect
    .poll(
      async () => {
        const [delivery] = await db
          .select()
          .from(confirmationDeliveries)
          .where(eq(confirmationDeliveries.orderId, order.id))
        return delivery?.body
      },
      { timeout: 15_000 },
    )
    .toContain('Test Product')

  const delivered = await fetch(`${origin}/api/orders/${order.id}`)
  expect(await delivered.json()).toMatchObject({
    confirmation: { sentAt: expect.any(String) },
  })

  const afterPayment = await customerCounts()
  expect(afterPayment).toEqual({
    ...before,
    completedOrdersCount: before.completedOrdersCount + 1,
  })

  const refunds = await Promise.all(
    [1, 2].map(async () => (await post(`/orders/${order.id}/refund`)).json()),
  )
  expect(refunds[0]).toEqual(refunds[1])
  expect(refunds[0]).toMatchObject({
    status: 'refunded',
    refund: { amountMinor: 2400, currency: 'GBP' },
  })
  expect(await customerCounts()).toEqual(afterPayment)
}, 18_000)

it('rolls back payment, stock, the customer count and confirmation together', async () => {
  const order = await create()
  const before = await customerCounts()
  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, productId))
  const queue = createOrderQueue(boss)

  await expect(
    payOrder(
      db,
      {
        ...queue,
        async scheduleConfirmation(tx, id) {
          await queue.scheduleConfirmation(tx, id)
          throw new Error('Confirmation queue unavailable')
        },
      },
      order.id,
      'success',
    ),
  ).rejects.toThrow('Confirmation queue unavailable')

  expect(await customerCounts()).toEqual(before)
  const [pending] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, order.id))
  expect(pending.status).toBe('open')
  expect(
    await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.orderId, order.id)),
  ).toHaveLength(0)

  const [after] = await db
    .select()
    .from(products)
    .where(eq(products.id, productId))
  expect(after.inStock).toBe(product.inStock)
  expect(
    await boss.findJobs(orderQueues.confirmation, {
      data: { orderId: order.id },
    }),
  ).toHaveLength(0)
})

it('preserves an exhausted confirmation and redrives it once the failure is fixed', async () => {
  const order = await create()
  const data = { orderId: order.id }
  const constraint = sql.identifier(
    'test_delivery_failure_' + order.id.replaceAll('-', ''),
  )

  await db.execute(sql`
    alter table confirmation_deliveries add constraint ${constraint}
    check ("orderId" <> ${sql.raw("'" + order.id + "'")}::uuid) not valid
  `)
  try {
    const paid = await post(`/orders/${order.id}/payment-attempts`, {
      outcome: 'success',
    })
    expect(paid.status).toBe(200)

    await expect
      .poll(() => boss.findJobs(orderQueues.failedConfirmation, { data }), {
        timeout: 45_000,
      })
      .toHaveLength(1)
    const [failed] = await boss.findJobs(orderQueues.failedConfirmation, {
      data,
    })
    expect(failed).toMatchObject({
      data,
      sourceName: orderQueues.confirmation,
      sourceRetryCount: 3,
    })
    const [saved] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
    expect(saved).toMatchObject({ status: 'paid' })
    expect(
      await db
        .select()
        .from(confirmationDeliveries)
        .where(eq(confirmationDeliveries.orderId, order.id)),
    ).toHaveLength(0)
  } finally {
    await db.execute(
      sql`alter table confirmation_deliveries drop constraint ${constraint}`,
    )
  }

  const [failed] = await boss.findJobs(orderQueues.failedConfirmation, { data })
  expect(
    await boss.redrive(orderQueues.failedConfirmation, { ids: [failed.id] }),
  ).toBe(1)
  expect(
    await boss.redrive(orderQueues.failedConfirmation, { ids: [failed.id] }),
  ).toBe(0)
  await expect
    .poll(
      () =>
        db
          .select()
          .from(confirmationDeliveries)
          .where(eq(confirmationDeliveries.orderId, order.id)),
      {
        timeout: 15_000,
      },
    )
    .toHaveLength(1)
}, 65_000)

it('applies a customer-owned electronics coupon only to eligible lines', async () => {
  const otherEmail = `${randomUUID()}@example.test`
  const electronicsId = randomUUID()
  const furnitureId = randomUUID()

  await db.insert(customers).values({
    id: otherEmail,
    email: otherEmail,
    name: 'Other customer',
    deliveryCountry: 'GB',
    orderCurrency: 'GBP',
  })

  await db.insert(products).values([
    {
      id: electronicsId,
      name: 'Speaker',
      category: 'electronics',
      inStock: 10,
      gbpMinor: 1000,
      shortDescription: '',
    },
    {
      id: furnitureId,
      name: 'Chair',
      category: 'furniture',
      inStock: 10,
      gbpMinor: 1000,
      shortDescription: '',
    },
  ])
  await db.insert(coupons).values({
    customerId: email,
    code: 'ELEC20',
    discountPercentage: 20,
    category: 'electronics',
  })

  const items = [
    { productId: electronicsId, quantity: 1 },
    { productId: furnitureId, quantity: 1 },
  ]
  const rejected = await post('/orders', {
    email: otherEmail,
    items,
    couponCode: 'ELEC20',
  })
  expect(rejected.status).toBe(400)
  expect(
    await db.select().from(orders).where(eq(orders.customerId, otherEmail)),
  ).toHaveLength(0)

  const furnitureOnly = await post('/orders', {
    email,
    items: [items[1]],
    couponCode: 'ELEC20',
  })
  expect(furnitureOnly.status).toBe(400)

  const accepted = await post('/orders', { email, items, couponCode: 'ELEC20' })
  expect(accepted.status).toBe(201)
  expect(await accepted.json()).toMatchObject({
    discountMinor: 200,
    vatMinor: 360,
    totalMinor: 2160,
    items: [
      { productId: electronicsId, discountMinor: 200 },
      { productId: furnitureId, discountMinor: 0 },
    ],
  })
})

it('rejects a missing GBP price and uses the EUR price for an Irish customer', async () => {
  const irishEmail = `${randomUUID()}@example.test`
  const euroProductId = randomUUID()

  await db.insert(customers).values({
    id: irishEmail,
    email: irishEmail,
    name: 'Irish customer',
    deliveryCountry: 'IE',
    orderCurrency: 'EUR',
  })

  await db.insert(products).values({
    id: euroProductId,
    name: 'EUR-only product',
    inStock: 10,
    eurMinor: 1000,
    shortDescription: '',
  })

  const items = [{ productId: euroProductId, quantity: 1 }]
  const rejected = await post('/orders', { email, items })
  expect(rejected.status).toBe(400)

  const accepted = await post('/orders', { email: irishEmail, items })
  expect(accepted.status).toBe(201)
  expect(await accepted.json()).toMatchObject({
    currency: 'EUR',
    vatMinor: 230,
    totalMinor: 1230,
  })
})

it('quotes reusable coupons without reserving stock and rejects OLD10', async () => {
  const payload = { email, items: [{ productId, quantity: 1 }] }
  await db.insert(coupons).values([
    { customerId: email, code: 'OLD10', expired: true, discountPercentage: 10 },
    { customerId: email, code: 'SAVE10', discountPercentage: 10 },
  ])
  expect(
    (await post('/orders/quote', { ...payload, couponCode: 'OLD10' })).status,
  ).toBe(400)
  expect(
    (await post('/orders', { ...payload, couponCode: 'OLD10' })).status,
  ).toBe(400)
  const [before] = await db
    .select()
    .from(products)
    .where(eq(products.id, productId))
  const discounted = { ...payload, couponCode: 'SAVE10' }
  const quote = await post('/orders/quote', discounted)
  expect(quote.status).toBe(200)
  expect(await quote.json()).toMatchObject({
    subtotalMinor: 1000,
    discountMinor: 100,
    vatMinor: 180,
    totalMinor: 1080,
  })
  const [afterQuote] = await db
    .select()
    .from(products)
    .where(eq(products.id, productId))
  expect(afterQuote.inStock).toBe(before.inStock)
  const order = await (await post('/orders', discounted)).json()
  expect(order.totalMinor).toBe(1080)
  expect(
    (await post(`/orders/${order.id}/payment-attempts`, { outcome: 'success' }))
      .status,
  ).toBe(200)
  expect((await (await post('/orders', discounted)).json()).totalMinor).toBe(
    1080,
  )
})

it('reserves the last unit, rejects unpaid refunds and restores it exactly once on expiry', async () => {
  const last = randomUUID()
  await db.insert(products).values({
    id: last,
    name: 'Last unit',
    shortDescription: '',
    gbpMinor: 1000,
    inStock: 1,
  })
  const payload = { email, items: [{ productId: last, quantity: 1 }] }
  const checkouts = await Promise.all([
    post('/orders', payload),
    post('/orders', payload),
  ])
  expect(checkouts.map((result) => result.status).sort()).toEqual([201, 409])
  const order = await checkouts.find((result) => result.ok)!.json()
  expect((await post(`/orders/${order.id}/refund`)).status).toBe(409)
  await db
    .update(orders)
    .set({ expiresAt: new Date(0) })
    .where(eq(orders.id, order.id))
  await Promise.all([expireDueOrders(db), expireDueOrders(db)])
  expect((await post(`/orders/${order.id}/refund`)).status).toBe(409)
  const [restored] = await db
    .select()
    .from(products)
    .where(eq(products.id, last))
  expect(restored.inStock).toBe(1)
  expect((await post('/orders', payload)).status).toBe(201)
})

it('replays concurrent checkout and payment requests and rejects a reused key with changed data', async () => {
  const key = randomUUID()
  const payload = { email, items: [{ productId, quantity: 1 }] }
  const checkouts = await Promise.all([
    post('/orders', payload, key),
    post('/orders', payload, key),
  ])
  expect(checkouts.map(({ status }) => status)).toEqual([201, 201])
  const [first, second] = await Promise.all(
    checkouts.map((response) => response.json()),
  )
  expect(second).toEqual(first)
  expect(
    (
      await post(
        '/orders',
        { ...payload, items: [{ productId, quantity: 2 }] },
        key,
      )
    ).status,
  ).toBe(409)
  const paymentKey = randomUUID()
  const path = `/orders/${first.id}/payment-attempts`
  const payments = await Promise.all([
    post(path, { outcome: 'failure' }, paymentKey),
    post(path, { outcome: 'failure' }, paymentKey),
  ])
  expect(payments.map(({ status }) => status)).toEqual([200, 200])
  const [attempt, repeated] = await Promise.all(
    payments.map((response) => response.json()),
  )
  expect(repeated).toEqual(attempt)
  expect((await post(path, { outcome: 'success' }, paymentKey)).status).toBe(
    409,
  )
  expect(
    await db
      .select()
      .from(paymentAttempts)
      .where(eq(paymentAttempts.orderId, first.id)),
  ).toHaveLength(1)
})

it('paginates history for the supplied email and rejects another customer cursor', async () => {
  expect((await fetch(`${origin}/api/orders`)).status).toBe(400)
  const other = `other-${randomUUID()}@example.test`
  await db.insert(customers).values({
    id: other,
    email: other,
    name: 'Other',
    deliveryCountry: 'GB',
    orderCurrency: 'GBP',
  })
  const otherOrder = await (
    await post('/orders', { email: other, items: [{ productId, quantity: 1 }] })
  ).json()
  const url = `${origin}/api/orders?email=${encodeURIComponent(email)}&limit=1`
  const first = await (await fetch(url)).json()
  expect(first.orders).toHaveLength(1)
  const second = await (await fetch(`${url}&cursor=${first.nextCursor}`)).json()
  expect(second.orders).toHaveLength(1)
  expect(second.orders[0].id).not.toBe(first.orders[0].id)
  expect((await fetch(`${url}&cursor=${otherOrder.id}`)).status).toBe(400)
  const ownHistory = await (
    await fetch(`${origin}/api/orders?email=${encodeURIComponent(other)}`)
  ).json()
  expect(ownHistory.orders.map((row: { id: string }) => row.id)).toEqual([
    otherOrder.id,
  ])
})

it('charges legacy open orders from available stock and expires legacy orders without releasing stock', async () => {
  const legacyProduct = randomUUID()
  await db.insert(products).values({
    id: legacyProduct,
    name: 'Legacy item',
    shortDescription: '',
    gbpMinor: 1000,
    inStock: 1,
  })
  const createdAt = new Date()
  const [open, due] = await db
    .insert(orders)
    .values(
      [new Date(createdAt.getTime() + 600_000), new Date(0)].map(
        (expiresAt) => ({
          createdAt,
          expiresAt,
          customerId: email,
          email,
          currency: 'GBP' as const,
          deliveryCountry: 'GB' as const,
          subtotalMinor: 1000,
          discountMinor: 0,
          vatMinor: 200,
          totalMinor: 1200,
          items: [
            {
              productId: legacyProduct,
              name: 'Legacy item',
              quantity: 1,
              unitMinor: 1000,
              subtotalMinor: 1000,
              discountMinor: 0,
              vatMinor: 200,
              totalMinor: 1200,
            },
          ],
        }),
      ),
    )
    .returning()
  const expiredPaymentPath = `/orders/${due.id}/payment-attempts`
  const key = randomUUID()
  for (let retry = 0; retry < 2; retry++) {
    const rejected = await post(expiredPaymentPath, { outcome: 'success' }, key)
    expect(rejected.status).toBe(409)
    expect(await rejected.json()).toMatchObject({
      message: 'The payment window expired.',
    })
  }
  const [atExpiry] = await db
    .select()
    .from(products)
    .where(eq(products.id, legacyProduct))
  expect(atExpiry.inStock).toBe(1)

  const paid = await post(`/orders/${open.id}/payment-attempts`, {
    outcome: 'success',
  })
  expect(paid.status).toBe(200)
  const [afterPayment] = await db
    .select()
    .from(products)
    .where(eq(products.id, legacyProduct))
  expect(afterPayment.inStock).toBe(0)
  expect((await post(`/orders/${open.id}/refund`)).status).toBe(200)
  const [afterRefund] = await db
    .select()
    .from(products)
    .where(eq(products.id, legacyProduct))
  expect(afterRefund.inStock).toBe(0)
})
