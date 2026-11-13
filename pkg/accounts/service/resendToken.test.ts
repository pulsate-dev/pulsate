import { Option, Result } from '@mikuroxina/mini-fn';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { notificationModule } from '../../intermodule/notification.ts';
import type { EventPublisher } from '../../internal/event/mod.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { MockClock } from '../../internal/id/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryInactiveAccountRepository } from '../adaptor/repository/dummy/inactiveAccount.ts';
import { InMemoryAccountVerifyTokenRepository } from '../adaptor/repository/dummy/verifyToken.ts';
import type { Account } from '../model/account.ts';
import {
  AccountMailAddressAlreadyVerifiedError,
  AccountNotFoundError,
} from '../model/errors.ts';
import { InactiveAccount } from '../model/inactiveAccount.ts';
import { generateDummyAccount } from '../testData/testData.ts';
import { ResendVerifyTokenService } from './resendToken.ts';
import { VerifyAccountTokenService } from './verifyToken.ts';

const inactiveAccountRepository = new InMemoryInactiveAccountRepository();
await inactiveAccountRepository.create(
  InactiveAccount.reconstruct({
    id: generateDummyID<Account>(),
    name: '@john@example.com',
    mail: 'johndoe@example.com',
    passphraseHash: 'hash',
    role: 'normal',
  }),
);

const verifyRepository = new InMemoryAccountVerifyTokenRepository();
const accountRepository = new InMemoryAccountRepository();
const mockClock = new MockClock(new Date('2023-09-10T00:00:00Z'));
const eventPublisher = {
  publishMany: vi.fn<EventPublisher['publishMany']>(async () =>
    Result.ok(undefined),
  ),
};

const verifyAccountTokenService = new VerifyAccountTokenService(
  verifyRepository,
  inactiveAccountRepository,
  accountRepository,
  mockClock,
  eventPublisher,
);

describe('ResendVerifyTokenService', () => {
  afterEach(() => inactiveAccountRepository.reset());

  it('resend verify token', async () => {
    await inactiveAccountRepository.create(
      InactiveAccount.reconstruct({
        id: generateDummyID<Account>(),
        name: '@john@example.com',
        mail: 'johndoe@example.com',
        passphraseHash: 'hash',
        role: 'normal',
      }),
    );
    const service = new ResendVerifyTokenService(
      inactiveAccountRepository,
      accountRepository,
      verifyAccountTokenService,
      notificationModule,
    );
    const actual = await service.handle('@john@example.com');
    expect(Option.isNone(actual)).toBe(true);
  });

  it('returns an error when the mail cannot be sent', async () => {
    await inactiveAccountRepository.create(
      InactiveAccount.reconstruct({
        id: generateDummyID<Account>(),
        name: '@john@example.com',
        mail: 'johndoe@example.com',
        passphraseHash: 'hash',
        role: 'normal',
      }),
    );
    const failure = new Error('mail server unavailable');
    vi.spyOn(notificationModule, 'sendEmailNotification').mockResolvedValueOnce(
      Result.err(failure),
    );
    const service = new ResendVerifyTokenService(
      inactiveAccountRepository,
      accountRepository,
      verifyAccountTokenService,
      notificationModule,
    );

    const actual = await service.handle('@john@example.com');

    expect(Option.unwrap(actual)).toBe(failure);
  });

  it('when account not found', async () => {
    const service = new ResendVerifyTokenService(
      inactiveAccountRepository,
      accountRepository,
      verifyAccountTokenService,
      notificationModule,
    );
    const actual = await service.handle('@a@example.com');

    expect(Option.isSome(actual)).toBe(true);
    if (Option.isNone(actual)) return;
    expect(actual[1]).toStrictEqual(
      new AccountNotFoundError('account not found', { cause: null }),
    );
  });

  it('rejects a verified account', async () => {
    await accountRepository.create(
      generateDummyAccount({ name: '@verified@example.com' }),
    );
    const service = new ResendVerifyTokenService(
      inactiveAccountRepository,
      accountRepository,
      verifyAccountTokenService,
      notificationModule,
    );

    const actual = await service.handle('@verified@example.com');

    expect(Option.unwrap(actual)).toBeInstanceOf(
      AccountMailAddressAlreadyVerifiedError,
    );
  });
});
