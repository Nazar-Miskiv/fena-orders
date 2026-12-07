import type { Order, Product, Quote } from '../model/orderTypes'

const request = async <T>(url: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok)
    throw new RequestError(
      response.status,
      data.message || `Request failed (${response.status})`,
    )

  return data as T
}

export class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export function newIdempotencyKey() {
  const random = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  )
}

export type Checkout = {
  email: string
  couponCode?: string
  items: { productId: string; quantity: number }[]
}

function post<T>(
  url: string,
  body?: unknown,
  key?: string,
  signal?: AbortSignal,
) {
  return request<T>(url, {
    method: 'POST',
    signal,
    headers: key ? { 'Idempotency-Key': key } : undefined,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function orderUrl(id: string) {
  return `/api/orders/${encodeURIComponent(id)}`
}

export const orderApi = {
  products: () => request<Product[]>('/api/products'),
  list: (email: string, cursor?: string) => {
    const query = new URLSearchParams({ email })
    if (cursor) query.set('cursor', cursor)
    return request<{ orders: Order[]; nextCursor: string | null }>(
      `/api/orders?${query}`,
    )
  },
  details: (id: string) => request<Order>(orderUrl(id)),

  quote: (checkout: Checkout, signal?: AbortSignal) =>
    post<Quote>('/api/orders/quote', checkout, undefined, signal),
  create: (checkout: Checkout, key: string) =>
    post<Order>('/api/orders', checkout, key),
  refund: (id: string) => post<Order>(`${orderUrl(id)}/refund`),

  pay: (id: string, outcome: 'success' | 'failure', key: string) =>
    post<{ order: Order }>(
      `${orderUrl(id)}/payment-attempts`,
      { outcome },
      key,
    ),
}
