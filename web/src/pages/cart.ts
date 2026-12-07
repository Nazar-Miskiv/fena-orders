import { createContext, useContext } from 'react'
import type { CartLine, Product } from '../features/orders/model/orderTypes'

export const CartContext = createContext<{
  lines: CartLine[]
  add: (product: Product) => void
  quantity: (id: string, count: number) => void
  clear: () => void
} | null>(null)

export function useCart() {
  const cart = useContext(CartContext)
  if (!cart) throw new Error('Cart provider is missing.')
  return cart
}

export function maxQuantity(product: Product) {
  return product.allowSellingWhenOutOfStock
    ? 999
    : Math.min(999, Math.max(0, product.inStock))
}
