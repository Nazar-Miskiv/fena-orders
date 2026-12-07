export type RequestedItem = {
  productId: string
  quantity: number
}

export type OrderItem = RequestedItem & {
  name: string
  unitMinor: number
  subtotalMinor: number
  discountMinor: number
  vatMinor: number
  totalMinor: number
}
