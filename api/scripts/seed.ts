import { connect } from '../src/db/connection'
import { coupons, customers, products } from '../src/db/schema'

const { db, pool } = connect()

try {
  await db.transaction(async (tx) => {
    await tx
      .insert(customers)
      .values([
        {
          id: 'gb',
          name: 'GB Demo Customer',
          email: 'gb@example.test',
          deliveryCountry: 'GB',
          orderCurrency: 'GBP',
        },
        {
          id: 'ie',
          name: 'IE Demo Customer',
          email: 'ie@example.test',
          deliveryCountry: 'IE',
          orderCurrency: 'EUR',
        },
      ])
      .onConflictDoNothing()

    await tx
      .insert(products)
      .values([
        {
          id: 'chair',
          name: 'Oak Chair',
          shortDescription: 'A solid oak dining chair.',
          category: 'furniture',
          inStock: 12,
          gbpMinor: 10000,
          eurMinor: 11000,
        },
        {
          id: 'speaker',
          name: 'Desk Speaker',
          shortDescription: 'A compact speaker for your desk.',
          category: 'electronics',
          inStock: 8,
          gbpMinor: 4500,
          eurMinor: 5000,
        },
        {
          id: 'desk',
          name: 'Writing Desk',
          shortDescription: 'Made to order, including when out of stock.',
          category: 'furniture',
          inStock: 0,
          allowSellingWhenOutOfStock: true,
          gbpMinor: 21000,
          eurMinor: 23000,
        },
        {
          id: 'hub',
          name: 'USB Hub',
          shortDescription: 'Available in GBP.',
          category: 'electronics',
          inStock: 3,
          gbpMinor: 1500,
        },
        {
          id: 'lamp',
          name: 'Desk Lamp',
          shortDescription: 'Currently out of stock.',
          inStock: 0,
          gbpMinor: 1800,
          eurMinor: 2000,
        },
      ])
      .onConflictDoNothing()

    await tx
      .insert(coupons)
      .values(
        ['gb', 'ie'].flatMap((customerId) => [
          { customerId, code: 'SAVE10', discountPercentage: 10 },
          {
            customerId,
            code: 'FURN20',
            discountPercentage: 20,
            category: 'furniture' as const,
          },
          { customerId, code: 'OLD10', discountPercentage: 10, expired: true },
        ]),
      )
      .onConflictDoNothing()
  })

  console.log('Demo data ready: gb@example.test, ie@example.test')
} finally {
  await pool.end()
}
