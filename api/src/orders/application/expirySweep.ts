import type { Db } from '../../db/connection'
import { expireDueOrders } from '../persistence/expiryStore'

export function startExpirySweep(db: Db) {
  let stopping = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let current: Promise<void>

  function run() {
    current = expireDueOrders(db)
      .then(() => undefined)
      .catch((error: unknown) => {
        console.error('Order expiry sweep failed:', error)
      })
      .finally(() => {
        if (!stopping) timer = setTimeout(run, 1000)
      })
  }

  run()
  return async () => {
    stopping = true
    clearTimeout(timer)
    await current
  }
}
