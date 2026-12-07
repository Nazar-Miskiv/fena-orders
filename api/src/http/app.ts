import { join } from 'node:path'
import express from 'express'
import { catalogRoutes } from '../catalog/routes'
import { handleError } from './errorHandler'
import type { PgBoss } from 'pg-boss'
import type { Db } from '../db/connection'
import { orderService } from '../orders/application/service'
import { orderRoutes } from '../orders/http/routes'
import { createOrderQueue } from '../queue/orderJobs'

export function appFor(db: Db, boss: PgBoss, webRoot?: string) {
  const app = express()
  const orders = orderService(db, createOrderQueue(boss))

  app.use(express.json({ limit: '32kb' }))

  app.get('/api/health', async (_req, res) => {
    await db.execute('select 1')
    res.json({ ok: true })
  })

  app.use('/api/products', catalogRoutes(db))
  app.use('/api/orders', orderRoutes(orders))

  app.use('/api', (_req, res) => {
    res.status(404).json({ message: 'Route not found.' })
  })

  if (webRoot) {
    app.use(express.static(webRoot))
    app.get(['/', '/checkout', '/orders', '/orders/:id'], (_req, res, next) => {
      res.sendFile(join(webRoot, 'index.html'), (error) => {
        if (error) next(error)
      })
    })
  }

  app.use((_req, res) => {
    res.status(404).json({ message: 'Route not found.' })
  })

  app.use(handleError)

  return app
}
