import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Kept out of prisma/, which is copied into the production image: the passphrase of the seeded accounts is public.
    seed: 'node scripts/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL!,
  },
});
