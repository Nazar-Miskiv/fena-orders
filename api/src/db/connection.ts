import 'dotenv/config'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'

export const databaseUrl =
  process.env.DATABASE_URL ??
  'postgres://fena:fena@127.0.0.1:55434/fena_orders_local'

export function connect(url = databaseUrl) {
  const pool = new pg.Pool({ connectionString: url })
  const db = drizzle(pool)

  return { db, pool }
}

export type Db = ReturnType<typeof connect>['db']
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export async function databaseTime(tx: Tx) {
  const { rows } = await tx.execute<{ now: string }>(
    'select clock_timestamp() as now',
  )

  return new Date(rows[0].now)
}
