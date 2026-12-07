import { createHash } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import type { Db, Tx } from '../../db/connection'
import { idempotencyKeys } from '../../db/schema'
import { OrderError } from '../domain/error'

export function idempotent<T>(
  db: Db,
  key: string | undefined,
  operation: string,
  input: unknown,
  run: (tx: Tx) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    if (!key) return run(tx)

    const fingerprint = createHash('sha256')
      .update(JSON.stringify([operation, input]))
      .digest('hex')
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
    )
    const [existing] = await tx
      .select()
      .from(idempotencyKeys)
      .where(eq(idempotencyKeys.key, key))
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new OrderError(
          'Idempotency-Key already belongs to a different request.',
          409,
        )
      }
      return existing.response as T
    }

    const response = await run(tx)
    await tx.insert(idempotencyKeys).values({
      key,
      fingerprint,
      response: sql`${JSON.stringify(response)}::jsonb`,
    })
    return response
  })
}
