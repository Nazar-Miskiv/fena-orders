import { Link, useParams } from 'react-router'
import { Button } from '../components/ui/button'
import { when } from '../features/orders/presentation/orderDisplay'
import { OrderSummary } from './OrderSummary'
import { useOrderDetails } from './useOrderDetails'

export function OrderDetailsPage() {
  const { id } = useParams()
  if (!id) return <p>Order not found.</p>
  return <OrderDetails key={id} id={id} />
}

function OrderDetails({ id }: { id: string }) {
  const { order, error, notice, busy, secondsRemaining, retry, submitAction } =
    useOrderDetails(id)

  return (
    <>
      <Link to="/orders" className="underline">
        Order history
      </Link>
      <h1 className="my-6 text-4xl font-semibold tracking-tight">
        Order details{' '}
        {order && (
          <span className="text-stone-500">#{order.id.slice(0, 8)}</span>
        )}
      </h1>
      {error && (
        <p role="alert" className="mb-3 text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mb-3 text-emerald-900">
          {notice}
        </p>
      )}
      {!order ? (
        error ? (
          <Button variant="outline" onClick={retry}>
            Retry
          </Button>
        ) : (
          <p role="status">Loading order…</p>
        )
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-2">
          <OrderSummary order={order} />
          <section className="panel md:col-span-2">
            <h2 className="mb-3 text-lg font-semibold">Order status</h2>
            <p className="capitalize">
              Order: {order.status === 'open' ? 'Pending' : order.status}
            </p>
            {order.lastPaymentAttempt && (
              <p className="mt-2">
                Last payment attempt:{' '}
                {order.lastPaymentAttempt.outcome === 'failure'
                  ? 'Declined'
                  : 'Successful'}{' '}
                · {when(order.lastPaymentAttempt.attemptedAt)}
              </p>
            )}
            {order.paidAt && (
              <p className="mt-2">
                Confirmation email:{' '}
                {order.confirmation
                  ? `Sent ${when(order.confirmation.sentAt)}`
                  : 'Delivery unconfirmed'}
              </p>
            )}
            {order.status === 'open' && (
              <>
                {secondsRemaining !== undefined && (
                  <p className="mt-2 text-sm">
                    {secondsRemaining > 0
                      ? 'Payment window: ' +
                        Math.floor(secondsRemaining / 60) +
                        ':' +
                        String(secondsRemaining % 60).padStart(2, '0')
                      : 'Checking payment deadline…'}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    disabled={busy}
                    onClick={() => void submitAction('success')}
                  >
                    Simulate successful payment
                  </Button>
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() => void submitAction('failure')}
                  >
                    Simulate failed payment
                  </Button>
                </div>
              </>
            )}
            {order.status === 'paid' && (
              <Button
                className="mt-4"
                disabled={busy}
                variant="outline"
                onClick={() => void submitAction('refund')}
              >
                Issue full refund
              </Button>
            )}
          </section>
        </div>
      )}
    </>
  )
}
