import { describe, expect, it } from 'vitest'
import { calculateOrder, normalizeItems } from '../src/orders/domain/pricing'

const chair = {
  id: 'chair',
  name: 'Chair',
  category: 'furniture' as const,
  inStock: 3,
  allowSellingWhenOutOfStock: false,
  gbpMinor: 1000,
  eurMinor: 1000,
}

const speaker = { ...chair, id: 'speaker', category: 'electronics' as const }

const quantities = new Map([['chair', 2]])
const coupon = {
  discountPercentage: 10,
  category: null,
}

const gb = { deliveryCountry: 'GB', orderCurrency: 'GBP' } as const
const ie = { deliveryCountry: 'IE', orderCurrency: 'EUR' } as const

describe('checkout pricing', () => {
  it('applies discount before country VAT and keeps minor units', () => {
    expect(calculateOrder(quantities, [chair], gb, coupon)).toMatchObject({
      subtotalMinor: 2000,
      discountMinor: 200,
      vatMinor: 360,
      totalMinor: 2160,
    })

    expect(calculateOrder(quantities, [chair], ie, coupon)).toMatchObject({
      subtotalMinor: 2000,
      discountMinor: 200,
      vatMinor: 414,
      totalMinor: 2214,
    })
  })

  it('discounts only matching product categories', () => {
    const mixed = calculateOrder(
      new Map([
        ['chair', 1],
        ['speaker', 1],
      ]),
      [chair, speaker],
      gb,
      { ...coupon, category: 'furniture' },
    )

    expect(mixed.items.map((item) => item.discountMinor)).toEqual([100, 0])

    expect(() =>
      calculateOrder(new Map([['speaker', 1]]), [speaker], gb, {
        ...coupon,
        category: 'furniture',
      }),
    ).toThrow(/does not apply/)
  })

  it('distinguishes a missing price and enforces stock unless backorders are allowed', () => {
    expect(() =>
      calculateOrder(quantities, [{ ...chair, eurMinor: null }], ie),
    ).toThrow(/unavailable/)

    expect(() =>
      calculateOrder(quantities, [{ ...chair, inStock: 0 }], gb),
    ).toThrow(/Insufficient/)

    expect(
      calculateOrder(
        quantities,
        [{ ...chair, inStock: 0, allowSellingWhenOutOfStock: true }],
        gb,
      ).totalMinor,
    ).toBe(2400)
  })

  it('combines repeated cart lines and bounds the combined quantity', () => {
    expect(
      normalizeItems([
        { productId: 'chair', quantity: 2 },
        { productId: 'chair', quantity: 3 },
      ]).get('chair'),
    ).toBe(5)

    expect(() =>
      normalizeItems([
        { productId: 'chair', quantity: 500 },
        { productId: 'chair', quantity: 500 },
      ]),
    ).toThrow(/Maximum/)
  })
})
