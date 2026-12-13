import { defineConfig } from 'drizzle-kit';

// Gera as migrações a partir de src/db/schema.ts: pnpm --filter @appfinanceiro/server exec drizzle-kit generate
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
