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
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { generateDummyAccount, principalOf } from '../testData/testData.ts';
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
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;
const sessionService = {
  forceRevokeAccountAllSessions: vi.fn<
    SessionService['forceRevokeAccountAllSessions']
  >(async () => Result.ok(undefined)),
};
const freezeService = new FreezeService(
  repository,
  sessionService as unknown as SessionService,
  eventPublisher,
);

describe('FreezeService', () => {
  beforeEach(() => {
    accounts = createAccounts();
    repository.reset(Object.values(accounts));
    vi.clearAllMocks();
  });

  it('set account freeze', async () => {
    const res = await freezeService.setFreeze(
      principalOf(accounts.admin),
      '@john@example.com',
    );

    expect(Result.isOk(res)).toBe(true);
    const account = Option.unwrap(
      await repository.findByName('@john@example.com'),
    );
    expect(account.isFrozen()).toBe(true);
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
    const edit = vi.spyOn(repository, 'edit');

    const res = await freezeService.setFreeze(
      principalOf(accounts.admin),
      '@john@example.com',
    );

    expect(Result.unwrapErr(res)).toBe(failure);
    expect(edit).not.toHaveBeenCalled();
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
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
      expect(accounts.admin.isFrozen()).toBe(false);
    });

    it('cannot freeze if actor is not admin or moderator', async () => {
      const result = await freezeService.setFreeze(
        principalOf(accounts.normal),
        '@john@example.com',
      );
      expect(Result.unwrapErr(result)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(accounts.target.isFrozen()).toBe(false);
    });

    it('moderator can freeze only normal account', async () => {
      const result = await freezeService.setFreeze(
        principalOf(accounts.moderator),
        '@alice@example.com',
      );
      expect(Result.unwrapErr(result)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(accounts.admin.isFrozen()).toBe(false);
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
      expect(accounts.target.isFrozen()).toBe(false);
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
      expect(accounts.target.isFrozen()).toBe(false);
    });
  });
});
