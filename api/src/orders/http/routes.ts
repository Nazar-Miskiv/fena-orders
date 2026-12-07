import { Router } from 'express'
import { z } from 'zod'
import type { orderService } from '../application/service'

const checkout = z.strictObject({
  email: z.string().trim().max(254).pipe(z.email()),
  couponCode: z.string().trim().max(40).optional(),
  items: z
    .array(
      z.strictObject({
        productId: z.string().min(1).max(100),
        quantity: z.number().int().min(1).max(999),
      }),
    )
    .min(1)
    .max(50),
})

const attempt = z.strictObject({ outcome: z.enum(['success', 'failure']) })
const id = z.uuid()

export function orderRoutes(orders: ReturnType<typeof orderService>) {
  const router = Router()

  router.get('/', async (_req, res) => {
    res.json(await orders.list())
  })

  router.post('/', async (req, res) => {
    res.status(201).json(await orders.create(checkout.parse(req.body)))
  })

  router.get('/:id', async (req, res) => {
    res.json(await orders.details(id.parse(req.params.id)))
  })

  router.post('/:id/payment-attempts', async (req, res) => {
    res.json(
      await orders.pay(
        id.parse(req.params.id),
        attempt.parse(req.body).outcome,
      ),
    )
  })

  router.post('/:id/refund', async (req, res) => {
    res.json(await orders.refund(id.parse(req.params.id)))
  })

  return router
}
