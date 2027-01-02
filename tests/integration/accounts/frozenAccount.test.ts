import { Result } from '@mikuroxina/mini-fn';
import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaFrozenAccountRepository } from '../../../pkg/accounts/adaptor/repository/prisma/frozenAccount.ts';
import type {
  AccountID,
  AccountName,
} from '../../../pkg/accounts/model/account.ts';
import { FrozenAccount } from '../../../pkg/accounts/model/frozenAccount.ts';
import { prismaClient } from '../../../pkg/adaptors/prisma.ts';
import {
  CAPTCHA_TOKEN,
  createAccount,
  errorOf,
  login,
  PASSPHRASE,
  request,
  summarize,
  tokensOf,
} from './helpers.ts';

let alice: Awaited<ReturnType<typeof createAccount>>;
let refreshToken: string;

// No API moves an account to frozen_account, so it is moved here.
beforeEach(async () => {
  alice = await createAccount('alice');
  refreshToken = (await tokensOf(alice.email)).refresh_token;
  const { passphraseHash } = await prismaClient.account.findUniqueOrThrow({
    where: { id: alice.id },
  });
  const res = await new PrismaFrozenAccountRepository(prismaClient).create(
    FrozenAccount.reconstruct({
      id: alice.id as AccountID,
      name: alice.name as AccountName,
      mail: alice.email,
      passphraseHash: passphraseHash ?? undefined,
      role: 'normal',
      frozenAt: new Date(),
    }),
  );
  expect(Result.isOk(res)).toBe(true);
  await prismaClient.$executeRaw`DELETE FROM account WHERE id = ${alice.id}`;
});

describe('an account in frozen_account', () => {
  it('cannot log in', async () => {
    expect(await summarize(await login(alice.email))).toStrictEqual(
      errorOf(403, 'YOU_ARE_FROZEN'),
    );
  });

  it('is not revealed to a login with a wrong passphrase', async () => {
    const res = await login(alice.email, 'wrong-passphrase-1');

    expect(await summarize(res)).toStrictEqual(errorOf(400, 'FAILED_TO_LOGIN'));
  });

  it('cannot refresh its token', async () => {
    const res = await request('POST', '/v0/refresh', {
      body: { refresh_token: refreshToken },
    });

    expect(await summarize(res)).toStrictEqual(errorOf(403, 'YOU_ARE_FROZEN'));
  });

  it.each([
    ['name', { email: 'other@example.com' }, 'ACCOUNT_NAME_IN_USE'],
    ['email', { name: 'bob' }, 'EMAIL_IN_USE'],
  ])('keeps its %s from being registered again', async (_, other, error) => {
    const res = await request('POST', '/v0/accounts', {
      body: {
        name: 'alice',
        email: alice.email,
        passphrase: PASSPHRASE,
        captcha_token: CAPTCHA_TOKEN,
        ...other,
      },
    });

    expect(await summarize(res)).toStrictEqual(errorOf(409, error));
  });

  it('keeps its email from being taken by an email change', async () => {
    const bob = await createAccount('bob');

    const res = await request('PATCH', '/v0/accounts/bob', {
      token: bob.token,
      body: { email: alice.email, bio: '' },
    });

    expect(await summarize(res)).toStrictEqual(errorOf(409, 'EMAIL_IN_USE'));
    expect((await login(bob.email)).status).toBe(200);
  });
});
