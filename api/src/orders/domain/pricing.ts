import { OrderError } from './error'
import type { OrderItem, RequestedItem } from './orderItem'

const vatRates = { GB: 20, IE: 23 }
const intMax = 2_147_483_647

type Category = 'furniture' | 'electronics' | null

type PricingProduct = {
  id: string
  name: string
  category: Category
  inStock: number
  allowSellingWhenOutOfStock: boolean
  gbpMinor: number | null
  eurMinor: number | null
}

type PricingCoupon = {
  category: Category
  discountPercentage: number
}

type PricingCustomer = {
  deliveryCountry: keyof typeof vatRates
  orderCurrency: 'GBP' | 'EUR'
}

export function normalizeItems(items: readonly RequestedItem[]) {
  const quantities = new Map<string, number>()

  for (const { productId, quantity } of items) {
    const count = (quantities.get(productId) ?? 0) + quantity

    if (count > 999)
      throw new OrderError('Maximum quantity per product is 999.')

    quantities.set(productId, count)
  }

  return quantities
}

function priceLine(
  product: PricingProduct,
  quantity: number,
  customer: PricingCustomer,
  coupon?: PricingCoupon,
): OrderItem {
  if (quantity > product.inStock && !product.allowSellingWhenOutOfStock) {
    throw new OrderError(`Insufficient stock for ${product.name}.`, 409)
  }

  const unitMinor =
    customer.orderCurrency === 'GBP' ? product.gbpMinor : product.eurMinor

  if (unitMinor === null)
    throw new OrderError(
      `${product.name} is unavailable in ${customer.orderCurrency}.`,
    )

  const subtotalMinor = unitMinor * quantity

  const discountMinor = coupon
    ? Math.round((subtotalMinor * coupon.discountPercentage) / 100)
    : 0

  const taxableMinor = subtotalMinor - discountMinor
  const vatMinor = Math.round(
    (taxableMinor * vatRates[customer.deliveryCountry]) / 100,
  )

  return {
    productId: product.id,
    name: product.name,
    quantity,
    unitMinor,
    subtotalMinor,
    discountMinor,
    vatMinor,
    totalMinor: taxableMinor + vatMinor,
  }
}

export function calculateOrder(
  requested: ReadonlyMap<string, number>,
  catalog: readonly PricingProduct[],
  customer: PricingCustomer,
  coupon?: PricingCoupon,
) {
  const byId = new Map(catalog.map((product) => [product.id, product]))
  const items: OrderItem[] = []
  let couponMatches = false

  for (const [productId, quantity] of requested) {
    const product = byId.get(productId)

    if (!product) throw new OrderError('A selected product was not found.')

    const lineCoupon =
      coupon &&
      (coupon.category === null || coupon.category === product.category)
        ? coupon
        : undefined
    couponMatches ||= lineCoupon !== undefined
    items.push(priceLine(product, quantity, customer, lineCoupon))
  }

  if (coupon && !couponMatches)
    throw new OrderError('This coupon does not apply to the selected products.')

  const totals = items.reduce(
    (sum, item) => ({
      subtotalMinor: sum.subtotalMinor + item.subtotalMinor,
      discountMinor: sum.discountMinor + item.discountMinor,
      vatMinor: sum.vatMinor + item.vatMinor,
      totalMinor: sum.totalMinor + item.totalMinor,
    }),
    { subtotalMinor: 0, discountMinor: 0, vatMinor: 0, totalMinor: 0 },
  )

  if (Object.values(totals).some((value) => value > intMax))
    throw new OrderError('Total exceeds the supported range.')

  return { items, ...totals }
}
