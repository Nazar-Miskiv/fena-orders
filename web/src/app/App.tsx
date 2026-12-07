import { OrdersPage } from '../pages/OrdersPage'
import { CheckoutPage } from '../pages/CheckoutPage'
import { OrderDetailsPage } from '../pages/OrderDetailsPage'
import { CatalogPage } from '../pages/CatalogPage'
import { useCart } from '../pages/cart'
import { Package } from 'lucide-react'
import { Link, NavLink, Route, Routes } from 'react-router'

function PageTitle({ title }: { title: string }) {
  return <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
}

export default function App() {
  const cart = useCart()
  const count = cart.lines.reduce((total, item) => total + item.quantity, 0)
  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="shell flex min-h-18 flex-wrap items-center justify-between gap-4 py-3">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <Package aria-hidden="true" size={22} /> Fena
          </Link>
          <nav
            aria-label="Main navigation"
            className="flex items-center gap-5 text-sm font-medium"
          >
            <NavLink to="/" end>
              Catalog
            </NavLink>
            <NavLink to="/orders">Orders</NavLink>
            <NavLink to="/checkout">Basket ({count})</NavLink>
          </nav>
        </div>
      </header>
      <main className="shell py-8 sm:py-12">
        <Routes>
          <Route index element={<CatalogPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/:id" element={<OrderDetailsPage />} />
          <Route
            path="*"
            element={
              <>
                <PageTitle title="Page not found" />
                <Link to="/">Back to catalog</Link>
              </>
            }
          />
        </Routes>
      </main>
    </>
  )
}
