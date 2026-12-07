import { asc, eq, inArray, sql } from 'drizzle-orm'
import type { Tx } from '../../db/connection'
import { products } from '../../db/schema'
import { OrderError } from '../domain/error'
import type { OrderItem } from '../domain/orderItem'

export function lockInventory(tx: Tx, ids: string[]) {
  return tx
    .select()
    .from(products)
    .where(inArray(products.id, ids))
    .orderBy(asc(products.id))
    .for('update')
}

export async function consumeInventory(
  tx: Tx,
  items: readonly OrderItem[],
  lockedProducts: readonly (typeof products.$inferSelect)[],
) {
  const productsById = new Map(
    lockedProducts.map((product) => [product.id, product]),
  )
  for (const item of items) {
    const product = productsById.get(item.productId)
    if (
      !product ||
      (product.inStock < item.quantity && !product.allowSellingWhenOutOfStock)
    ) {
      throw new OrderError(`Insufficient stock for ${item.name}.`, 409)
    }
  }

  for (const item of items) {
    await tx
      .update(products)
      .set({ inStock: sql`${products.inStock} - ${item.quantity}` })
      .where(eq(products.id, item.productId))
  }
}

export async function releaseInventory(tx: Tx, items: readonly OrderItem[]) {
  const quantities = new Map<string, number>()
  for (const { productId, quantity } of items) {
    quantities.set(productId, (quantities.get(productId) ?? 0) + quantity)
  }
  if (!quantities.size) return
  const lockedProducts = await lockInventory(tx, [...quantities.keys()])
  for (const product of lockedProducts) {
    await tx
      .update(products)
      .set({
        inStock: sql`${products.inStock} + ${quantities.get(product.id)}`,
      })
      .where(eq(products.id, product.id))
  }
}
