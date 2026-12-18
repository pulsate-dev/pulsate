import { afterAll, beforeEach, vi } from 'vitest';

import { prismaClient } from '../../pkg/adaptors/prisma.ts';
import { valkeyClient } from '../../pkg/adaptors/valkey.ts';

// The app wires its adapters when the modules load, so tests cannot inject them; the external ones are replaced here instead.
vi.mock('../../pkg/accounts/adaptor/captcha/turnstile.ts', async () => {
  const { Ether } = await import('@mikuroxina/mini-fn');
  const { captchaSymbol } = await import('../../pkg/accounts/model/captcha.ts');
  const { StubCaptchaValidator } = await import('./stubs/captcha.ts');
  return {
    TurnstileCaptchaValidator: StubCaptchaValidator,
    newTurnstileCaptchaValidator: () =>
      Ether.newEther(captchaSymbol, () => new StubCaptchaValidator()),
  };
});

vi.mock('../../pkg/notification/adaptor/email/genericSender.ts', async () => {
  const { Ether } = await import('@mikuroxina/mini-fn');
  const { emailSenderSymbol } = await import(
    '../../pkg/notification/model/emailSender.ts'
  );
  const { StubEmailSender } = await import('./stubs/emailSender.ts');
  return {
    SmtpEmailSender: StubEmailSender,
    smtpEmailSender: () =>
      Ether.newEther(emailSenderSymbol, () => new StubEmailSender()),
  };
});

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
