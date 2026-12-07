import type { Order } from '../model/orderTypes'

export const money = (minor: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(
    (minor || 0) / 100,
  )

export const when = (date: string) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(date))

export const badgeColor: Record<Order['status'], string> = {
  open: 'blue',
  paid: 'teal',
  expired: 'gray',
  refunded: 'violet',
}
