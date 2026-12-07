import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../components/ui/button'
import { orderApi } from '../features/orders/api/orderApi'
import { CartItems } from './CatalogPage'
import { useCart } from './cart'

export function CheckoutPage() {
  const cart = useCart()
  const navigate = useNavigate()
  const submitting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || !cart.lines.length) return
    const fields = new FormData(event.currentTarget)
    const couponCode = String(fields.get('coupon')).trim()
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const order = await orderApi.create({
        email: String(fields.get('email')).trim(),
        ...(couponCode ? { couponCode } : {}),
        items: cart.lines.map(({ product, quantity }) => ({
          productId: product.id,
          quantity,
        })),
      })
      cart.clear()
      navigate('/orders/' + encodeURIComponent(order.id))
    } catch (reason) {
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
              />
            </label>
            <label className="block text-sm font-medium">
              Coupon code (optional)
              <input className="field mt-1" name="coupon" maxLength={40} />
            </label>
            {error && (
              <p role="alert" className="text-sm text-red-800">
                {error}
              </p>
            )}
            <Button
              type="submit"
              disabled={!cart.lines.length}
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
