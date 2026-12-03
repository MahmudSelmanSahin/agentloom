import { defineConfig } from 'drizzle-kit'

// `pnpm db:generate` writes SQL migrations from src/main/db/schema.ts.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/main/db/schema.ts',
  out: './src/main/db/migrations'
})
