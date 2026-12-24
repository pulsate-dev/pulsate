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
import { MockClock } from '../../internal/id/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryFrozenAccountRepository } from '../adaptor/repository/dummy/frozenAccount.ts';
import type { Account } from '../model/account.ts';
import {
  AccountAlreadyFrozenError,
  AccountInsufficientPermissionError,
} from '../model/errors.ts';
import {
  generateDummyAccount,
  generateDummyFrozenAccount,
  principalOf,
} from '../testData/testData.ts';
import { FreezeService } from './freeze.ts';
import type { SessionService } from './session.ts';

// NOTE: Accounts are mutated by the service, so they are rebuilt for every test.
const createAccounts = () => ({
  target: generateDummyAccount({ name: '@john@example.com' }),
  admin: generateDummyAccount({ name: '@alice@example.com', role: 'admin' }),
  moderator: generateDummyAccount({
    name: '@bob@example.com',
    role: 'moderator',
  }),
  normal: generateDummyAccount({ name: '@carol@example.com' }),
  frozenAdmin: generateDummyAccount({
    name: '@erin@example.com',
    role: 'admin',
    frozen: 'frozen',
  }),
  notActivatedAdmin: generateDummyAccount({
    name: '@frank@example.com',
    role: 'admin',
    status: 'notActivated',
  }),
});
let accounts = createAccounts();
const repository = new InMemoryAccountRepository();
const frozenRepository = new InMemoryFrozenAccountRepository();
const frozenAt = new Date('2026-01-01T00:00:00.000Z');
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;
const sessionService = {
  forceRevokeAccountAllSessions: vi.fn<
    SessionService['forceRevokeAccountAllSessions']
  >(async () => Result.ok(undefined)),
};
const freezeService = new FreezeService({
  accountRepository: repository,
  frozenAccountRepository: frozenRepository,
  sessionService: sessionService as unknown as SessionService,
  clock: new MockClock(frozenAt),
  eventPublisher,
});

const isFrozen = async (account: Account) =>
  Option.isSome(await frozenRepository.findByID(account.getID()));

describe('FreezeService', () => {
  beforeEach(() => {
    accounts = createAccounts();
    repository.reset(Object.values(accounts));
    frozenRepository.reset();
    vi.clearAllMocks();
  });

  it('set account freeze', async () => {
    const res = await freezeService.setFreeze(
      principalOf(accounts.admin),
      '@john@example.com',
    );

    expect(Result.isOk(res)).toBe(true);
    const frozen = Option.unwrap(
      await frozenRepository.findByName('@john@example.com'),
    );
    expect(frozen.getID()).toBe(accounts.target.getID());
    expect(frozen.getMail()).toBe(accounts.target.getMail());
    expect(frozen.getPassphraseHash()).toBe(
      accounts.target.getPassphraseHash(),
    );
    expect(frozen.getRole()).toBe('normal');
    expect(frozen.getFrozenAt()).toStrictEqual(frozenAt);
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'account.admin.frozen' }),
    ]);
  });

  it('revokes all sessions of the account', async () => {
    await freezeService.setFreeze(
      principalOf(accounts.admin),
      '@john@example.com',
    );

    expect(
      sessionService.forceRevokeAccountAllSessions,
    ).toHaveBeenCalledExactlyOnceWith(accounts.target.getID());
  });

  it('does not save the account when its sessions cannot be revoked', async () => {
    const failure = new Error('session store unavailable');
    sessionService.forceRevokeAccountAllSessions.mockResolvedValueOnce(
      Result.err(failure),
    );

    const res = await freezeService.setFreeze(
      principalOf(accounts.admin),
      '@john@example.com',
    );

    expect(Result.unwrapErr(res)).toBe(failure);
    expect(await isFrozen(accounts.target)).toBe(false);
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
  });

  it('does not announce the freeze when the data cannot be moved', async () => {
    const failure = new Error('database unavailable');
    vi.spyOn(frozenRepository, 'create').mockResolvedValueOnce(
      Result.err(failure),
    );

    const res = await freezeService.setFreeze(
      principalOf(accounts.admin),
      '@john@example.com',
    );

    expect(Result.unwrapErr(res)).toBe(failure);
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
  });

  describe('an account already frozen', () => {
    const frozenModerator = generateDummyFrozenAccount(
      generateDummyAccount({ name: '@dave@example.com', role: 'moderator' }),
    );

    it.each([
      ['admin', AccountAlreadyFrozenError],
      ['moderator', AccountInsufficientPermissionError],
      ['normal', AccountInsufficientPermissionError],
    ] as const)(
      'is authorized by the role it had: %s',
      async (actor, expected) => {
        await frozenRepository.create(frozenModerator);

        const res = await freezeService.setFreeze(
          principalOf(accounts[actor]),
          '@dave@example.com',
        );

        expect(Result.unwrapErr(res)).toBeInstanceOf(expected);
        expect(
          sessionService.forceRevokeAccountAllSessions,
        ).not.toHaveBeenCalled();
        expect(eventPublisher.publishMany).not.toHaveBeenCalled();
      },
    );
  });

  it('moderator can freeze a normal account', async () => {
    const res = await freezeService.setFreeze(
      principalOf(accounts.moderator),
      '@john@example.com',
    );

    expect(Result.isOk(res)).toBe(true);
  });

  describe('permission check', () => {
    it('cannot freeze self', async () => {
      const result = await freezeService.setFreeze(
        principalOf(accounts.admin),
        '@alice@example.com',
      );

      expect(Result.unwrapErr(result)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(await isFrozen(accounts.admin)).toBe(false);
    });

    it('cannot freeze if actor is not admin or moderator', async () => {
      const result = await freezeService.setFreeze(
        principalOf(accounts.normal),
        '@john@example.com',
      );
      expect(Result.unwrapErr(result)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(await isFrozen(accounts.target)).toBe(false);
    });

    it('moderator can freeze only normal account', async () => {
      const result = await freezeService.setFreeze(
        principalOf(accounts.moderator),
        '@alice@example.com',
      );
      expect(Result.unwrapErr(result)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(await isFrozen(accounts.admin)).toBe(false);
    });

    it.each([
      { title: 'a frozen actor', actor: 'frozenAdmin' as const },
      { title: 'a not activated actor', actor: 'notActivatedAdmin' as const },
    ])('cannot freeze with $title', async ({ actor }) => {
      const result = await freezeService.setFreeze(
        principalOf(accounts[actor]),
        '@john@example.com',
      );

      expect(Result.unwrapErr(result)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(await isFrozen(accounts.target)).toBe(false);
      expect(
        sessionService.forceRevokeAccountAllSessions,
      ).not.toHaveBeenCalled();
      expect(eventPublisher.publishMany).not.toHaveBeenCalled();
    });

    it('cannot freeze as an anonymous principal', async () => {
      const result = await freezeService.setFreeze(
        { kind: 'anonymous' },
        '@john@example.com',
      );

      expect(Result.unwrapErr(result)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(await isFrozen(accounts.target)).toBe(false);
    });
  });
});
