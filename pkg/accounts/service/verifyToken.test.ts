import { Option, Result } from '@mikuroxina/mini-fn';
import {
  beforeEach,
  describe,
  expect,
  it,
  type MockedObject,
  vi,
} from 'vitest';

import type { EventPublisher } from '../../internal/event/mod.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { MockClock } from '../../internal/id/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryInactiveAccountRepository } from '../adaptor/repository/dummy/inactiveAccount.ts';
import { InMemoryAccountVerifyTokenRepository } from '../adaptor/repository/dummy/verifyToken.ts';
import type { Account } from '../model/account.ts';
import {
  AccountMailAddressVerificationTokenInvalidError,
  AccountNotFoundError,
} from '../model/errors.ts';
import { InactiveAccount } from '../model/inactiveAccount.ts';
import { generateDummyAccount } from '../testData/testData.ts';
import { VerifyAccountTokenService } from './verifyToken.ts';

const testInactiveAccount = InactiveAccount.reconstruct({
  id: generateDummyID<Account>(),
  name: '@johndoe@example.com',
  mail: 'johndoe@example.com',
  passphraseHash: 'hash',
  role: 'normal',
});

const repository = new InMemoryAccountVerifyTokenRepository();
const inactiveAccountRepository = new InMemoryInactiveAccountRepository();
const accountRepository = new InMemoryAccountRepository();

const mockClock = new MockClock(new Date('2023-09-10T00:00:00Z'));
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;

const service = new VerifyAccountTokenService(
  repository,
  inactiveAccountRepository,
  accountRepository,
  mockClock,
  eventPublisher,
);

describe('VerifyAccountTokenService', () => {
  beforeEach(async () => {
    repository.reset();
    inactiveAccountRepository.reset();
    accountRepository.reset();
    vi.clearAllMocks();
    await inactiveAccountRepository.create(testInactiveAccount);
  });

  it('generate/verify account verify token', async () => {
    const token = await service.generate('@johndoe@example.com');
    expect(
      Option.isNone(await repository.findByID(testInactiveAccount.getID())),
    ).toBe(false);
    const verify = await service.verify(
      '@johndoe@example.com',
      Result.unwrap(token),
    );

    expect(Result.isOk(token)).toBe(true);
    expect(Result.isOk(verify)).toBe(true);
    expect(
      Option.isNone(await repository.findByID(testInactiveAccount.getID())),
    ).toBe(true);
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'account.activated' }),
    ]);
  });

  it('expired token', async () => {
    const generateClock = new MockClock(new Date('2023-09-10T00:00:00Z'));
    const verifyClock = new MockClock(new Date('2023-09-18T00:00:00Z'));
    const dummyService = new VerifyAccountTokenService(
      repository,
      inactiveAccountRepository,
      accountRepository,
      generateClock,
      eventPublisher,
    );
    const token = await dummyService.generate('@johndoe@example.com');

    const verifyService = new VerifyAccountTokenService(
      repository,
      inactiveAccountRepository,
      accountRepository,
      verifyClock,
      eventPublisher,
    );
    const verify = await verifyService.verify(
      '@johndoe@example.com',
      Result.unwrap(token),
    );

    expect(Result.isOk(token)).toBe(true);
    expect(Result.isOk(verify)).toBe(false);
  });

  it('invalid token', async () => {
    const token = await service.generate('@johndoe@example.com');
    const verify = await service.verify('@johndoe@example.com', '000000');

    expect(Result.isOk(token)).toBe(true);
    expect(Result.isOk(verify)).toBe(false);
  });

  it.each([
    [
      'a verified account',
      '@verified@example.com',
      AccountMailAddressVerificationTokenInvalidError,
    ],
    ['an unknown account', '@nobody@example.com', AccountNotFoundError],
  ] as const)('rejects verifying %s', async (_, name, expected) => {
    await accountRepository.create(
      generateDummyAccount({ name: '@verified@example.com' }),
    );

    const res = await service.verify(name, '000000');

    expect(Result.unwrapErr(res)).toBeInstanceOf(expected);
  });
});
