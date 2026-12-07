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

export type Quote = {
  currency: 'GBP' | 'EUR'
  subtotalMinor: number
  discountMinor: number
  vatMinor: number
  totalMinor: number
  items: OrderItem[]
}

export type Order = Quote & {
  id: string
  createdAt: string
  expiresAt: string
  paidAt?: string | null
  status: 'open' | 'paid' | 'expired' | 'refunded'
  lastPaymentAttempt?: {
    outcome: 'success' | 'failure'
    attemptedAt: string
  } | null
  confirmation?: { sentAt: string } | null
  refund?: { amountMinor: number; currency: string; refundedAt: string } | null
}

export type CartLine = { product: Product; quantity: number }
export type OrderAction = 'success' | 'failure' | 'refund'
