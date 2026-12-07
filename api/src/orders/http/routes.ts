import { Router } from 'express'
import { z } from 'zod'
import type { orderService } from '../application/service'

const email = z.string().trim().max(254).pipe(z.email())
const checkout = z.strictObject({
  email,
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
const key = z.string().trim().min(1).max(128).optional()
const history = z.object({
  email,
  limit: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(100))
    .optional(),
  cursor: id.optional(),
})

export function orderRoutes(orders: ReturnType<typeof orderService>) {
  const router = Router()

  router.get('/', async (req, res) => {
    const { email, limit, cursor } = history.parse(req.query)
    res.json(await orders.list(email, limit ?? 20, cursor))
  })

  router.post('/quote', async (req, res) => {
    res.json(await orders.quote(checkout.parse(req.body)))
  })

  router.post('/', async (req, res) => {
    res
      .status(201)
      .json(
        await orders.create(
          checkout.parse(req.body),
          key.parse(req.get('Idempotency-Key')),
        ),
      )
  })

  router.get('/:id', async (req, res) => {
    res.json(await orders.details(id.parse(req.params.id)))
  })

  router.post('/:id/payment-attempts', async (req, res) => {
    res.json(
      await orders.pay(
        id.parse(req.params.id),
        attempt.parse(req.body).outcome,
        key.parse(req.get('Idempotency-Key')),
      ),
    )
  })

  router.post('/:id/refund', async (req, res) => {
    res.json(await orders.refund(id.parse(req.params.id)))
  })

  return router
}
