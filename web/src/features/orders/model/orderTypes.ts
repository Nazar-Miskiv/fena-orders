export type Product = {
  id: string
  name: string
  shortDescription: string
  inStock: number
  allowSellingWhenOutOfStock: boolean
  category: string | null
  gbpMinor: number | null
  eurMinor: number | null
}

type OrderItem = {
  productId: string
  name: string
  quantity: number
  unitMinor: number
  subtotalMinor: number
  discountMinor: number
  vatMinor: number
  totalMinor: number
}

export type Order = {
  id: string
  createdAt: string
  expiresAt: string
  status: 'open' | 'paid' | 'expired' | 'refunded'
  paymentStatus: 'pending' | 'paid' | 'expired' | 'refunded'
  currency: 'GBP' | 'EUR'
  subtotalMinor: number
  discountMinor: number
  vatMinor: number
  totalMinor: number
  items: OrderItem[]
  refund?: { amountMinor: number; currency: string; refundedAt: string } | null
}

export type CartLine = { product: Product; quantity: number }
export type OrderAction = 'success' | 'failure' | 'refund'
