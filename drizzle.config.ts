import 'dotenv/config'
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: './api/src/db/schema.ts',
  out: './drizzle',

  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      'postgres://fena:fena@127.0.0.1:55434/fena_orders_local',
  },
})
