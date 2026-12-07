import type { Order, Product } from '../model/orderTypes'

const request = async <T>(url: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok)
    throw new Error(data.message || `Request failed (${response.status})`)

  return data as T
}

type Checkout = {
  email: string
  couponCode?: string
  items: { productId: string; quantity: number }[]
}

function post<T>(url: string, body?: unknown) {
  return request<T>(url, {
    method: 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function orderUrl(id: string) {
  return `/api/orders/${encodeURIComponent(id)}`
}

export const orderApi = {
  products: () => request<Product[]>('/api/products'),
  list: () => request<Order[]>('/api/orders'),
  details: (id: string) => request<Order>(orderUrl(id)),

  create: (checkout: Checkout) => post<Order>('/api/orders', checkout),
  refund: (id: string) => post<Order>(`${orderUrl(id)}/refund`),

  pay: (id: string, outcome: 'success' | 'failure') =>
    post<{ order: Order }>(`${orderUrl(id)}/payment-attempts`, { outcome }),
}
