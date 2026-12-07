import type { orders } from '../../db/schema'

export function presentOrder({
  email: _email,
  customerId: _customerId,
  inventoryReserved: _inventoryReserved,
  ...order
}: typeof orders.$inferSelect) {
  return {
    ...order,
    refund: order.refundedAt
      ? {
          amountMinor: order.totalMinor,
          currency: order.currency,
          refundedAt: order.refundedAt,
        }
      : null,
  }
}
