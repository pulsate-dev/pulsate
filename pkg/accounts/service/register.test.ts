import { Option, Result } from '@mikuroxina/mini-fn';
import { afterEach, describe, expect, it, type MockedObject, vi } from 'vitest';
import { notificationModule } from '../../intermodule/notification.ts';
import type { EventPublisher } from '../../internal/event/mod.ts';
import { MockClock, SnowflakeIDGenerator } from '../../internal/id/mod.ts';
import { Argon2idPasswordEncoder } from '../../internal/password/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryFrozenAccountRepository } from '../adaptor/repository/dummy/frozenAccount.ts';
import { InMemoryInactiveAccountRepository } from '../adaptor/repository/dummy/inactiveAccount.ts';
import { InMemoryAccountVerifyTokenRepository } from '../adaptor/repository/dummy/verifyToken.ts';
import type { AccountName, AccountRole } from '../model/account.ts';
import {
  AccountMailAddressAlreadyInUseError,
  AccountNameAlreadyInUseError,
} from '../model/errors.ts';
import { InactiveAccount } from '../model/inactiveAccount.ts';
import {
  generateDummyAccount,
  generateDummyFrozenAccount,
} from '../testData/testData.ts';
import { RegisterService } from './register.ts';
import { VerifyAccountTokenService } from './verifyToken.ts';

const inactiveAccountRepository = new InMemoryInactiveAccountRepository();
const accountRepository = new InMemoryAccountRepository();
const frozenAccountRepository = new InMemoryFrozenAccountRepository();
const verifyRepository = new InMemoryAccountVerifyTokenRepository();
const mockClock = new MockClock(new Date('2023-09-10T00:00:00Z'));
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;

const registerService: RegisterService = new RegisterService({
  repository: inactiveAccountRepository,
  accountRepository,
  frozenAccountRepository,
  idGenerator: new SnowflakeIDGenerator(1, mockClock),
  passwordEncoder: new Argon2idPasswordEncoder(),
  notificationModule: notificationModule,
  verifyAccountTokenService: new VerifyAccountTokenService(
    verifyRepository,
    inactiveAccountRepository,
    accountRepository,
    mockClock,
    eventPublisher,
  ),
  eventPublisher,
});

const exampleInput = {
  name: '@john_doe@example.com' as AccountName,
  mail: 'johndoe@example.com',
  passphrase: 'password',
  role: 'normal' as AccountRole,
};

describe('RegisterService', () => {
  afterEach(() => {
    inactiveAccountRepository.reset();
    accountRepository.reset();
    frozenAccountRepository.reset();
    vi.clearAllMocks();
  });

  it('register account', async () => {
    const res = await registerService.handle(
      exampleInput.name,
      exampleInput.mail,
      exampleInput.passphrase,
      exampleInput.role,
    );
    const account = Result.unwrap(res);

    expect(account.getName()).toBe(exampleInput.name);
    expect(account.getMail()).toBe(exampleInput.mail);
    expect(account.getRole()).toBe(exampleInput.role);
    expect(account.isActivated()).toBe(false);
  });

  it('leaves no account behind when the mail cannot be sent', async () => {
    const failure = new Error('mail server unavailable');
    vi.spyOn(verifyRepository, 'create');
    vi.spyOn(notificationModule, 'sendEmailNotification').mockResolvedValueOnce(
      Result.err(failure),
    );

    const res = await registerService.handle(
      exampleInput.name,
      exampleInput.mail,
      exampleInput.passphrase,
      exampleInput.role,
    );

    expect(Result.unwrapErr(res)).toBe(failure);
    const [accountID] = vi.mocked(verifyRepository.create).mock.calls[0] ?? [];
    if (!accountID) throw new Error('no token was created');
    expect(Option.isNone(await verifyRepository.findByID(accountID))).toBe(
      true,
    );
    expect(
      Option.isNone(
        await inactiveAccountRepository.findByName(exampleInput.name),
      ),
    ).toBe(true);
    expect(eventPublisher.publishMany).not.toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'account.registered' }),
    ]);
  });

  it('publishes account.registered event', async () => {
    const res = await registerService.handle(
      exampleInput.name,
      exampleInput.mail,
      exampleInput.passphrase,
      exampleInput.role,
    );
    if (Result.isErr(res)) return;

    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'account.registered' }),
    ]);
  });

  it('rejects passphrase shorter than requirements', async () => {
    const res = await registerService.handle(
      exampleInput.name,
      exampleInput.mail,
      'short',
      exampleInput.role,
    );

    expect(Result.isErr(res)).toBe(true);
  });

  it.each([
    ['name', { name: exampleInput.name }, AccountNameAlreadyInUseError],
    [
      'mail address',
      { mail: exampleInput.mail },
      AccountMailAddressAlreadyInUseError,
    ],
  ])('rejects the %s of a verified account', async (_, taken, expected) => {
    await accountRepository.create(generateDummyAccount(taken));

    const res = await registerService.handle(
      exampleInput.name,
      exampleInput.mail,
      exampleInput.passphrase,
      exampleInput.role,
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(expected);
  });

  it.each([
    ['name', { name: exampleInput.name }, AccountNameAlreadyInUseError],
    [
      'mail address',
      { mail: exampleInput.mail },
      AccountMailAddressAlreadyInUseError,
    ],
  ])('rejects the %s of a frozen account', async (_, taken, expected) => {
    await frozenAccountRepository.create(
      generateDummyFrozenAccount(generateDummyAccount(taken)),
    );

    const res = await registerService.handle(
      exampleInput.name,
      exampleInput.mail,
      exampleInput.passphrase,
      exampleInput.role,
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(expected);
  });

  it.each([
    ['name', { name: exampleInput.name }, AccountNameAlreadyInUseError],
    [
      'mail address',
      { mail: exampleInput.mail },
      AccountMailAddressAlreadyInUseError,
    ],
  ])('rejects the %s of an unverified account', async (_, taken, expected) => {
    const other = generateDummyAccount(taken);
    await inactiveAccountRepository.create(
      InactiveAccount.reconstruct({
        id: other.getID(),
        name: other.getName(),
        mail: other.getMail(),
        passphraseHash: 'hash',
        role: 'normal',
      }),
    );

    const res = await registerService.handle(
      exampleInput.name,
      exampleInput.mail,
      exampleInput.passphrase,
      exampleInput.role,
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(expected);
  });
});
