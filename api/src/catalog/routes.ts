import { Router } from 'express'
import { asc } from 'drizzle-orm'
import type { Db } from '../db/connection'
import { products } from '../db/schema'

export function catalogRoutes(db: Db) {
  const router = Router()

  router.get('/', async (_req, res) => {
    const catalog = await db.select().from(products).orderBy(asc(products.name))

    res.json(catalog)
  })

  return router
}
