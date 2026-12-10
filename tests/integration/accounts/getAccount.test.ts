import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import { PrismaAccountRepository } from '../../../pkg/accounts/adaptor/repository/prisma/prisma.ts';
import { generateDummyAccount } from '../../../pkg/accounts/testData/testData.ts';
import { prismaClient } from '../../../pkg/adaptors/prisma.ts';
import { app } from '../../../pkg/app.ts';

const accountRepository = new PrismaAccountRepository(prismaClient);

describe('GET /v0/accounts/:identifier', () => {
  it('returns the account found by name', async () => {
    const account = generateDummyAccount({
      name: '@alice@example.com',
      nickname: 'Alice',
      bio: 'hello',
    });
    Result.unwrap(await accountRepository.create(account));

    const res = await app.request('/v0/accounts/@alice@example.com');

    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual({
      id: account.getID(),
      name: '@alice@example.com',
      nickname: 'Alice',
      bio: 'hello',
      avatar: '',
      header: '',
      followed_count: 0,
      following_count: 0,
      note_count: 0,
    });
  });

  it('returns the account found by ID', async () => {
    const account = generateDummyAccount();
    Result.unwrap(await accountRepository.create(account));

    const res = await app.request(`/v0/accounts/${account.getID()}`);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: account.getID() });
  });

  it('returns 404 when the account does not exist', async () => {
    const res = await app.request('/v0/accounts/@nobody@example.com');

    expect(res.status).toBe(404);
    expect(await res.json()).toStrictEqual({ error: 'ACCOUNT_NOT_FOUND' });
  });
});
