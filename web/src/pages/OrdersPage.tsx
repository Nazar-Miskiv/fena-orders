import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/ui/button'
import { orderApi } from '../features/orders/api/orderApi'
import type { Order } from '../features/orders/model/orderTypes'
import { money, when } from '../features/orders/presentation/orderDisplay'

export function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>()
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let active = true
    orderApi.list().then(
      (items) => {
        if (active) setOrders(items)
      },
      (reason: Error) => {
        if (active) setError(reason.message)
      },
    )
    return () => {
      active = false
    }
  }, [reload])

  return (
    <>
      <h1 className="mb-6 text-4xl font-semibold tracking-tight">Orders</h1>
      {error ? (
        <div className="panel">
          <p role="alert">{error}</p>
          <Button
            variant="outline"
            onClick={() => {
              setError('')
              setReload(reload + 1)
            }}
          >
            Retry
          </Button>
        </div>
      ) : !orders ? (
        <p role="status">Loading orders…</p>
      ) : !orders.length ? (
        <div className="panel">
          <p>No orders yet.</p>
          <Link to="/" className="underline">
            Browse the catalog
          </Link>
        </div>
      ) : (
        <div className="panel">
          <table className="hidden w-full text-left text-sm sm:table">
            <thead>
              <tr className="border-b border-stone-200">
                <th className="pb-3">Order</th>
                <th className="pb-3">Created</th>
                <th className="pb-3">Order status</th>
                <th className="pb-3">Payment status</th>
                <th className="pb-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {orders.map((order) => (
                <tr key={order.id}>
                  <td className="py-3">
                    <Link
                      className="font-semibold underline"
                      to={'/orders/' + order.id}
                    >
                      #{order.id.slice(0, 8)}
                    </Link>
                  </td>
                  <td>{when(order.createdAt)}</td>
                  <td className="capitalize">{order.status}</td>
                  <td className="capitalize">{order.paymentStatus}</td>
                  <td className="text-right">
                    {money(order.totalMinor, order.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="divide-y divide-stone-200 sm:hidden">
            {orders.map((order) => (
              <li key={order.id} className="space-y-1 py-3">
                <Link
                  className="font-semibold underline"
                  to={'/orders/' + order.id}
                >
                  Order #{order.id.slice(0, 8)}
                </Link>
                <p>
                  {when(order.createdAt)} ·{' '}
                  {money(order.totalMinor, order.currency)}
                </p>
                <p>
                  Order: {order.status} · Payment: {order.paymentStatus}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
