import type { Order } from '../features/orders/model/orderTypes'
import { money, when } from '../features/orders/presentation/orderDisplay'

export function OrderSummary({ order }: { order: Order }) {
  const format = (amount: number) => money(amount, order.currency)
  return (
    <>
      <section className="panel">
        <h2 className="mb-3 text-lg font-semibold">Items</h2>
        <ul className="divide-y divide-stone-200">
          {order.items.map((item) => (
            <li
              key={item.productId}
              className="flex flex-wrap justify-between gap-2 py-3"
            >
              <span>
                {item.quantity} × {item.name}
              </span>
              <span>{format(item.unitMinor)} each</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <h2 className="mb-3 text-lg font-semibold">Order summary</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-2">
          <dt>Subtotal</dt>
          <dd>{format(order.subtotalMinor)}</dd>
          <dt>Discount</dt>
          <dd>{format(order.discountMinor)}</dd>
          <dt>VAT</dt>
          <dd>{format(order.vatMinor)}</dd>
          <dt className="font-semibold">Total</dt>
          <dd className="font-semibold">{format(order.totalMinor)}</dd>
          {order.refund && (
            <>
              <dt>Refunded on {when(order.refund.refundedAt)}</dt>
              <dd>{format(order.refund.amountMinor)}</dd>
            </>
          )}
        </dl>
      </section>
    </>
  )
}
