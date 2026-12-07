// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { CartContext } from './cart'
import { CheckoutPage } from './CheckoutPage'
import { OrderDetailsPage } from './OrderDetailsPage'

const item = {
  productId: 'chair',
  name: 'Chair',
  quantity: 1,
  unitMinor: 10000,
  subtotalMinor: 10000,
  discountMinor: 1000,
  vatMinor: 1800,
  totalMinor: 10800,
}
const quote = {
  currency: 'GBP',
  subtotalMinor: 10000,
  discountMinor: 1000,
  vatMinor: 1800,
  totalMinor: 10800,
  items: [item],
}
const order = {
  ...quote,
  id: 'test-order',
  status: 'open',
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  lastPaymentAttempt: {
    outcome: 'failure',
    attemptedAt: new Date().toISOString(),
  },
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('previews checkout totals and recalculates after changing the coupon', async () => {
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    expect(url).toBe('/api/orders/quote')
    const input = JSON.parse(String(options.body))
    const totals =
      input.couponCode === 'SAVE10'
        ? quote
        : { ...quote, discountMinor: 0, vatMinor: 2000, totalMinor: 12000 }
    return Response.json(totals)
  })
  vi.stubGlobal('fetch', fetch)
  const product = {
    id: 'chair',
    name: 'Chair',
    shortDescription: '',
    category: 'furniture',
    inStock: 1,
    allowSellingWhenOutOfStock: false,
    gbpMinor: 10000,
    eurMinor: null,
  }
  render(
    <MemoryRouter>
      <CartContext.Provider
        value={{
          lines: [{ product, quantity: 1 }],
          quantity: vi.fn(),
          add: vi.fn(),
          clear: vi.fn(),
        }}
      >
        <CheckoutPage />
      </CartContext.Provider>
    </MemoryRouter>,
  )

  const create = screen.getByRole('button', {
    name: 'Create order',
  }) as HTMLButtonElement
  expect(create.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Email'), {
    target: { value: 'gb@example.test' },
  })
  expect(await screen.findByText('£120.00')).toBeTruthy()
  fireEvent.change(screen.getByLabelText(/Coupon code/), {
    target: { value: 'SAVE10' },
  })
  expect(create.disabled).toBe(true)
  expect(await screen.findByText('£108.00')).toBeTruthy()
  expect(screen.getByText('£10.00')).toBeTruthy()
  expect(screen.getByText('£18.00')).toBeTruthy()
  expect(create.disabled).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('shows a saved decline upon reopening details and shows confirmation after payment', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(order))
    .mockResolvedValueOnce(
      Response.json({
        ...order,
        status: 'paid',
        paidAt: order.createdAt,
        lastPaymentAttempt: {
          outcome: 'success',
          attemptedAt: order.createdAt,
        },
        confirmation: { sentAt: order.createdAt },
      }),
    )
  vi.stubGlobal('fetch', fetch)
  const details = (
    <MemoryRouter initialEntries={['/orders/test-order']}>
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailsPage />} />
      </Routes>
    </MemoryRouter>
  )
  const first = render(details)
  expect(await screen.findByText(/Last payment attempt: Declined/)).toBeTruthy()
  expect(screen.getByText('Order: Pending')).toBeTruthy()
  expect(
    screen.getByRole('button', { name: 'Simulate successful payment' }),
  ).toBeTruthy()
  first.unmount()
  render(details)
  expect(await screen.findByText(/Confirmation email: Sent/)).toBeTruthy()
  expect(screen.getByText(/Last payment attempt: Successful/)).toBeTruthy()
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
})

it('lets the server decide whether payment is late when the browser clock is ahead', async () => {
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 20 * 60_000)
  const fetch = vi.fn(async (url: string) =>
    url.endsWith('/payment-attempts')
      ? Response.json({ order: { ...order, status: 'paid' } })
      : Response.json(order),
  )
  vi.stubGlobal('fetch', fetch)
  try {
    render(
      <MemoryRouter initialEntries={['/orders/test-order']}>
        <Routes>
          <Route path="/orders/:id" element={<OrderDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByText('Checking payment deadline…')
    fireEvent.click(
      screen.getByRole('button', { name: 'Simulate successful payment' }),
    )
    expect(await screen.findByText('Order: paid')).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith(
      '/api/orders/test-order/payment-attempts',
      expect.objectContaining({ method: 'POST' }),
    )
  } finally {
    clock.mockRestore()
  }
})

it('refreshes the order after replaying an idempotent payment response', async () => {
  const paid = { ...order, status: 'paid' }
  const details = vi
    .fn()
    .mockResolvedValueOnce(Response.json(order))
    .mockResolvedValueOnce(Response.json(order))
    .mockResolvedValueOnce(Response.json(paid))
  const pay = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('Connection lost'))
    .mockResolvedValueOnce(Response.json({ outcome: 'failure', order }))
  vi.stubGlobal('fetch', (_url: string, options?: RequestInit) =>
    options?.method === 'POST' ? pay(options.headers) : details(),
  )
  render(
    <MemoryRouter initialEntries={['/orders/test-order']}>
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailsPage />} />
      </Routes>
    </MemoryRouter>,
  )
  const decline = await screen.findByRole('button', {
    name: 'Simulate failed payment',
  })
  fireEvent.click(decline)
  expect((await screen.findByRole('alert')).textContent).toBe('Connection lost')
  await waitFor(() =>
    expect((decline as HTMLButtonElement).disabled).toBe(false),
  )
  fireEvent.click(decline)
  expect(await screen.findByText('Order: paid')).toBeTruthy()
  expect(pay).toHaveBeenCalledTimes(2)
  expect(pay.mock.calls[0]?.[0]).toHaveProperty(
    'Idempotency-Key',
    expect.any(String),
  )
  expect(pay.mock.calls[1]?.[0]).toEqual(pay.mock.calls[0]?.[0])
})

const auditProduct = {
  id: 'chair',
  name: 'Chair',
  shortDescription: '',
  category: 'furniture',
  inStock: 2,
  allowSellingWhenOutOfStock: false,
  gbpMinor: 10000,
  eurMinor: null,
}

function renderAuditCheckout() {
  return render(
    <MemoryRouter>
      <CartContext.Provider
        value={{
          lines: [{ product: auditProduct, quantity: 1 }],
          add: vi.fn(),
          quantity: vi.fn(),
          clear: vi.fn(),
        }}
      >
        <CheckoutPage />
      </CartContext.Provider>
    </MemoryRouter>,
  )
}

it('recovers a previously failed quote without editing the basket or email', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(
        { message: 'Service temporarily unavailable' },
        { status: 503 },
      ),
    )
    .mockResolvedValueOnce(Response.json(quote))
  vi.stubGlobal('fetch', fetch)
  renderAuditCheckout()
  fireEvent.change(screen.getByLabelText('Email'), {
    target: { value: 'gb@example.test' },
  })
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Service temporarily unavailable',
  )
  fireEvent.click(screen.getByRole('button', { name: 'Retry quote' }))
  expect(await screen.findByText('£108.00')).toBeTruthy()
})

it('reuses a checkout key after leaving the page during a lost response', async () => {
  const requests: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: RequestInit) => {
      if (url === '/api/orders/quote') {
        return requests.length
          ? Response.json({ message: 'Insufficient stock' }, { status: 409 })
          : Response.json(quote)
      }
      requests.push(options.headers)
      throw new TypeError('Connection lost')
    }),
  )
  for (let visit = 0; visit < 2; visit++) {
    const page = renderAuditCheckout()
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'gb@example.test' },
    })
    if (visit === 0) await screen.findByText('£108.00')
    else await screen.findByText('Insufficient stock')
    fireEvent.click(
      screen.getByRole('button', {
        name: visit === 0 ? 'Create order' : 'Retry order',
      }),
    )
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Connection lost',
    )
    page.unmount()
  }
  expect(requests).toHaveLength(2)
  expect(requests[1]).toEqual(requests[0])
})

it('refreshes the open order while a behind browser clock still shows time remaining', async () => {
  const deadline = Date.now() - 1000
  const expiredOrder = { ...order, expiresAt: new Date(deadline).toISOString() }
  const fakeClock = vi
    .spyOn(Date, 'now')
    .mockReturnValue(deadline - 20 * 60_000)
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(expiredOrder))
    .mockResolvedValue(Response.json({ ...expiredOrder, status: 'expired' }))
  vi.stubGlobal('fetch', fetch)
  try {
    render(
      <MemoryRouter initialEntries={['/orders/test-order']}>
        <Routes>
          <Route path="/orders/:id" element={<OrderDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Payment window: 20:00')).toBeTruthy()
    expect(
      await screen.findByText('Order: expired', {}, { timeout: 5000 }),
    ).toBeTruthy()
  } finally {
    fakeClock.mockRestore()
  }
})
