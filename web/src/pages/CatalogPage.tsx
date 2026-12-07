import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/ui/button'
import { orderApi } from '../features/orders/api/orderApi'
import type { Product } from '../features/orders/model/orderTypes'
import { money } from '../features/orders/presentation/orderDisplay'
import { maxQuantity, useCart } from './cart'

export function CartItems() {
  const cart = useCart()
  if (!cart.lines.length) return <p>Your basket is empty.</p>
  return (
    <ul className="divide-y divide-stone-200">
      {cart.lines.map(({ product, quantity }) => (
        <li
          key={product.id}
          className="flex flex-wrap items-center justify-between gap-2 py-3"
        >
          <span className="font-medium">{product.name}</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              aria-label={'Decrease ' + product.name}
              onClick={() => cart.quantity(product.id, quantity - 1)}
            >
              −
            </Button>
            <span>{quantity}</span>
            <Button
              type="button"
              variant="outline"
              aria-label={'Increase ' + product.name}
              disabled={quantity >= maxQuantity(product)}
              onClick={() => cart.quantity(product.id, quantity + 1)}
            >
              +
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label={'Remove ' + product.name}
              onClick={() => cart.quantity(product.id, 0)}
            >
              Remove
            </Button>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function CatalogPage() {
  const cart = useCart()
  const [products, setProducts] = useState<Product[]>()
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [category, setCategory] = useState('all')

  useEffect(() => {
    let current = true
    orderApi.products().then(
      (items) => {
        if (current) setProducts(items)
      },
      (reason: Error) => {
        if (current) setError(reason.message)
      },
    )
    return () => {
      current = false
    }
  }, [reload])

  const categories = [
    ...new Set(
      products?.flatMap((product) =>
        product.category ? [product.category] : [],
      ),
    ),
  ]
  const visible = products?.filter(
    (product) => category === 'all' || product.category === category,
  )

  return (
    <>
      <h1 className="mb-6 text-4xl font-semibold tracking-tight">Catalog</h1>
      <div className="grid gap-7 lg:grid-cols-[1fr_20rem]">
        <section aria-label="Products">
          <label className="mb-5 block max-w-56 text-sm font-medium">
            Category
            <select
              className="field mt-1"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="all">All categories</option>
              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          {error ? (
            <div role="alert" className="panel">
              {error}{' '}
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
          ) : !visible ? (
            <p role="status">Loading products…</p>
          ) : !visible.length ? (
            <p>No products in this category.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {visible.map((product) => {
                const selected =
                  cart.lines.find((line) => line.product.id === product.id)
                    ?.quantity ?? 0
                const prices = [
                  product.gbpMinor === null
                    ? null
                    : money(product.gbpMinor, 'GBP'),
                  product.eurMinor === null
                    ? null
                    : money(product.eurMinor, 'EUR'),
                ].filter(Boolean)
                return (
                  <li
                    key={product.id}
                    className="panel flex flex-col items-start gap-3"
                  >
                    <h2 className="text-lg font-semibold">{product.name}</h2>
                    <p className="grow text-sm text-stone-600">
                      {product.shortDescription}
                    </p>
                    <p className="font-medium">
                      {prices.join(' / ') || 'Price unavailable'}
                    </p>
                    <p className="text-sm">
                      {product.inStock > 0
                        ? product.inStock + ' in stock'
                        : product.allowSellingWhenOutOfStock
                          ? 'Available to backorder'
                          : 'Out of stock'}
                    </p>
                    <Button
                      disabled={
                        !prices.length || selected >= maxQuantity(product)
                      }
                      onClick={() => cart.add(product)}
                    >
                      Add to basket
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        <aside className="panel hidden self-start lg:block" aria-label="Basket">
          <h2 className="mb-3 text-lg font-semibold">Basket</h2>
          <CartItems />
          {cart.lines.length > 0 && (
            <Button asChild className="mt-4 w-full">
              <Link to="/checkout">Checkout</Link>
            </Button>
          )}
        </aside>
      </div>
    </>
  )
}
