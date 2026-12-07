import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/ui/button'
import { orderApi } from '../features/orders/api/orderApi'
import type { Order } from '../features/orders/model/orderTypes'
import { money, when } from '../features/orders/presentation/orderDisplay'

export function OrdersPage() {
  const [email, setEmail] = useState(
    () => sessionStorage.getItem('order-history-email') ?? '',
  )
  const [query, setQuery] = useState(email)
  const [orders, setOrders] = useState<Order[]>()
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!query) return
    let active = true
    setBusy(true)
    orderApi
      .list(query)
      .then(
        (page) => {
          if (!active) return
          setOrders(page.orders)
          setCursor(page.nextCursor)
        },
        (reason: Error) => {
          if (active) setError(reason.message)
        },
      )
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [query, reload])

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = email.trim().toLowerCase()
    sessionStorage.setItem('order-history-email', value)
    setQuery(value)
    setOrders(undefined)
    setCursor(null)
    setError('')
    setReload((count) => count + 1)
  }

  async function loadMore() {
    if (!cursor || busy) return
    setBusy(true)
    setError('')
    try {
      const page = await orderApi.list(query, cursor)
      setOrders((current) => [...(current ?? []), ...page.orders])
      setCursor(page.nextCursor)
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not load orders.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h1 className="mb-6 text-4xl font-semibold tracking-tight">Orders</h1>
      <form
        onSubmit={search}
        className="panel mb-6 flex flex-wrap items-end gap-3"
      >
        <label className="text-sm font-medium">
          Customer email
          <input
            className="field mt-1"
            type="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <Button type="submit" disabled={busy}>
          Find orders
        </Button>
      </form>
      {error && (
        <p role="alert" className="mb-3 text-red-800">
          {error}
        </p>
      )}
      {!query || (!orders && error) ? null : !orders ? (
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
                  <td className="capitalize">
                    {order.status === 'open' ? 'Pending' : order.status}
                  </td>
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
                  Order: {order.status === 'open' ? 'Pending' : order.status}
                </p>
              </li>
            ))}
          </ul>
          {cursor && (
            <Button
              className="mt-4"
              variant="outline"
              disabled={busy}
              onClick={() => void loadMore()}
            >
              Load more
            </Button>
          )}
        </div>
      )}
    </>
  )
}
