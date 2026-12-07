import { useState, type ReactNode } from 'react'
import type { CartLine, Product } from '../features/orders/model/orderTypes'
import { CartContext, maxQuantity } from './cart'

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([])

  function add(product: Product) {
    setLines((current) => {
      const line = current.find((item) => item.product.id === product.id)
      const limit = maxQuantity(product)
      if (!limit || (line && line.quantity >= limit)) return current
      if (line)
        return current.map((item) =>
          item === line ? { product, quantity: line.quantity + 1 } : item,
        )
      return [...current, { product, quantity: 1 }]
    })
  }

  function quantity(id: string, count: number) {
    if (!Number.isInteger(count)) return
    setLines((current) =>
      current.flatMap((line) => {
        if (line.product.id !== id) return [line]
        if (count <= 0) return []
        return [
          { ...line, quantity: Math.min(count, maxQuantity(line.product)) },
        ]
      }),
    )
  }

  return (
    <CartContext.Provider
      value={{ lines, add, quantity, clear: () => setLines([]) }}
    >
      {children}
    </CartContext.Provider>
  )
}
