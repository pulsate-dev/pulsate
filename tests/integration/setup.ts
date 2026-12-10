import { afterAll, beforeEach } from 'vitest';

import { prismaClient } from '../../pkg/adaptors/prisma.ts';
import { valkeyClient } from '../../pkg/adaptors/valkey.ts';

beforeEach(async () => {
  // Read from the catalog instead of hardcoding so that new tables are cleaned without editing this file.
  // _prisma_migrations is excluded because truncating it makes `prisma migrate deploy` re-apply every migration.
  const tables = await prismaClient.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;
  const names = tables.map(({ tablename }) => `"public"."${tablename}"`);
  // TRUNCATE cannot bind table names as parameters, so the Unsafe variant is used; the names come from the catalog, not from user input.
  // CASCADE in a single statement avoids ordering tables by foreign keys.
  await prismaClient.$executeRawUnsafe(
    `TRUNCATE TABLE ${names.join(', ')} CASCADE`,
  );
  await valkeyClient.flushdb();
});

afterAll(async () => {
  await prismaClient.$disconnect();
  await valkeyClient.quit();
});
