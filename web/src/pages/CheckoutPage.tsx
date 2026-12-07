import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../components/ui/button'
import {
  newIdempotencyKey,
  orderApi,
  RequestError,
  type Checkout,
} from '../features/orders/api/orderApi'
import type { Quote } from '../features/orders/model/orderTypes'
import { OrderTotals } from './OrderSummary'
import { CartItems } from './CatalogPage'
import { useCart } from './cart'

export function CheckoutPage() {
  const cart = useCart()
  const navigate = useNavigate()
  const submitting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const [email, setEmail] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [preview, setPreview] = useState<{
    input: string
    quote?: Quote
    error?: string
  }>()
  const request = useRef<{ input: string; key: string } | null>(null)
  const input = JSON.stringify({
    email: email.trim().toLowerCase(),
    couponCode: couponCode.trim().toUpperCase() || undefined,
    items: cart.lines.map(({ product, quantity }) => ({
      productId: product.id,
      quantity,
    })),
  } satisfies Checkout)
  const canQuote =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && cart.lines.length > 0
  const currentPreview = preview?.input === input ? preview : undefined

  useEffect(() => {
    if (!canQuote) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void orderApi
        .quote(JSON.parse(input) as Checkout, controller.signal)
        .then(
          (quote) => {
            if (!controller.signal.aborted) setPreview({ input, quote })
          },
          (reason: Error) => {
            if (!controller.signal.aborted)
              setPreview({ input, error: reason.message })
          },
        )
    }, 250)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [canQuote, input])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || !currentPreview?.quote) return
    submitting.current = true
    setBusy(true)
    setError('')
    if (request.current?.input !== input) {
      request.current = { input, key: newIdempotencyKey() }
    }
    try {
      const order = await orderApi.create(
        JSON.parse(input) as Checkout,
        request.current.key,
      )
      sessionStorage.setItem('order-history-email', email.trim().toLowerCase())
      cart.clear()
      navigate('/orders/' + encodeURIComponent(order.id))
    } catch (reason) {
      if (reason instanceof RequestError && reason.status < 500)
        request.current = null
      setError(reason instanceof Error ? reason.message : 'Checkout failed.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <h1 className="mb-6 text-4xl font-semibold tracking-tight">Checkout</h1>
      <form
        className="grid items-start gap-6 lg:grid-cols-[1fr_24rem]"
        onSubmit={submit}
      >
        <section className="panel">
          <h2 className="mb-3 text-lg font-semibold">Basket</h2>
          <fieldset disabled={busy}>
            <CartItems />
          </fieldset>
          <Link to="/" className="mt-4 inline-block underline">
            Back to catalog
          </Link>
        </section>
        <section className="panel">
          <h2 className="mb-4 text-lg font-semibold">Order contact</h2>
          <fieldset disabled={busy} className="space-y-4">
            <label className="block text-sm font-medium">
              Email
              <input
                className="field mt-1"
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  setError('')
                }}
              />
            </label>
            <label className="block text-sm font-medium">
              Coupon code (optional)
              <input
                className="field mt-1"
                name="coupon"
                maxLength={40}
                value={couponCode}
                onChange={(event) => {
                  setCouponCode(event.target.value)
                  setError('')
                }}
              />
            </label>
            {canQuote && !currentPreview && (
              <p role="status">Calculating total…</p>
            )}
            {currentPreview?.quote && (
              <OrderTotals quote={currentPreview.quote} />
            )}
            {(error || currentPreview?.error) && (
              <p role="alert" className="text-sm text-red-800">
                {error || currentPreview?.error}
              </p>
            )}
            <Button
              type="submit"
              disabled={!currentPreview?.quote}
              className="w-full"
            >
              {busy ? 'Creating order…' : 'Create order'}
            </Button>
          </fieldset>
        </section>
      </form>
    </>
  )
}
