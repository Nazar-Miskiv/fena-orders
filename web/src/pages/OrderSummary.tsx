import type { Order, Quote } from '../features/orders/model/orderTypes'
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
        <OrderTotals quote={order} refund={order.refund} />
      </section>
    </>
  )
}

export function OrderTotals({
  quote,
  refund,
}: {
  quote: Quote
  refund?: Order['refund']
}) {
  const format = (amount: number) => money(amount, quote.currency)
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-2">
      <dt>Subtotal</dt>
      <dd>{format(quote.subtotalMinor)}</dd>
      <dt>Discount</dt>
      <dd>{format(quote.discountMinor)}</dd>
      <dt>VAT</dt>
      <dd>{format(quote.vatMinor)}</dd>
      <dt className="font-semibold">Total</dt>
      <dd className="font-semibold">{format(quote.totalMinor)}</dd>
      {refund && (
        <>
          <dt>Refunded on {when(refund.refundedAt)}</dt>
          <dd>{format(refund.amountMinor)}</dd>
        </>
      )}
    </dl>
  )
}
