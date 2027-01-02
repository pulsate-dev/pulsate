import { Result } from '@mikuroxina/mini-fn';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { MockClock, SnowflakeIDGenerator } from '../../internal/id/mod.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { Account, AccountID } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import type { SessionRepository } from '../model/repository.ts';
import type { Session } from '../model/session.ts';
import { SessionService } from './session.ts';

const accountID = generateDummyID<Account>();
const now = new Date('2026-01-01T00:00:00Z');
const owner: Principal<AccountID> = { kind: 'account', accountId: accountID };
const expiration = () => new Date(now.getTime() + 10000);

const repository: SessionRepository = {
  create: vi.fn(async () => Result.ok(undefined)),
  verify: vi.fn(async () => Result.ok(undefined)),
  revokeSingleSession: vi.fn(async () => Result.ok(undefined)),
  revokeAccountAllSessions: vi.fn(async () => Result.ok(undefined)),
  forceRevokeAccountAllSessions: vi.fn(async () => Result.ok(undefined)),
};
const mockClock = new MockClock(now);
const service = new SessionService(
  repository,
  new SnowflakeIDGenerator(0, mockClock),
  mockClock,
);
const reserve = async () => Result.unwrap(await service.reserve());

describe('SessionService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the saved session after one repository operation', async () => {
    const expiresAt = expiration();

    const session = Result.unwrap(
      await service.create(await reserve(), accountID, expiresAt),
    );

    expect(session.getAccountID()).toBe(accountID);
    expect(session.getExpiresAt()).toEqual(expiresAt);
    expect(repository.create).toHaveBeenCalledExactlyOnceWith(
      session,
      expect.any(String),
    );
    const createCall = vi.mocked(repository.create).mock.calls[0];
    if (!createCall) {
      throw new Error('repository.create was not called');
    }
    const [, initialRevokedThrough] = createCall;
    expect(BigInt(session.getID())).toBeGreaterThan(
      BigInt(initialRevokedThrough),
    );
  });

  it('returns uncertain creation errors without automatically retrying', async () => {
    const error = new Error('Connection lost');
    vi.mocked(repository.create).mockResolvedValueOnce(Result.err(error));

    expect(
      Result.unwrapErr(
        await service.create(await reserve(), accountID, expiration()),
      ),
    ).toBe(error);
    expect(repository.create).toHaveBeenCalledTimes(1);
  });

  it.each([new Date(Number.NaN), new Date('2026-01-01T00:00:00Z')])(
    'does not save a session with invalid expiration %s',
    async (expiresAt) => {
      expect(
        Result.isErr(
          await service.create(await reserve(), accountID, expiresAt),
        ),
      ).toBe(true);
      expect(repository.create).not.toHaveBeenCalled();
    },
  );

  it('shares the ID sequence between session creation and account revocation', async () => {
    const session = Result.unwrap(
      await service.create(await reserve(), accountID, expiration()),
    );

    await service.revokeAccountAllSessions(owner, accountID, session.getID());

    expect(repository.revokeAccountAllSessions).toHaveBeenCalledExactlyOnceWith(
      accountID,
      session.getID(),
      expect.any(String),
    );
    const revokeCall = vi.mocked(repository.revokeAccountAllSessions).mock
      .calls[0];
    if (!revokeCall) {
      throw new Error('repository.revokeAccountAllSessions was not called');
    }
    const [, , revokedThrough] = revokeCall;
    expect(BigInt(revokedThrough)).toBeGreaterThan(BigInt(session.getID()));
  });

  it('revokes the sessions created so far without a current session', async () => {
    const session = Result.unwrap(
      await service.create(await reserve(), accountID, expiration()),
    );

    await service.forceRevokeAccountAllSessions(accountID);

    const [call] = vi.mocked(repository.forceRevokeAccountAllSessions).mock
      .calls;
    if (!call) {
      throw new Error('the repository was not called');
    }
    const [revokedAccountID, revokedThrough] = call;
    expect(revokedAccountID).toBe(accountID);
    expect(BigInt(revokedThrough)).toBeGreaterThan(BigInt(session.getID()));
  });

  it('captures expiration before asynchronous operations', async () => {
    const expiresAt = expiration();
    const expected = new Date(expiresAt);

    const result = service.create(await reserve(), accountID, expiresAt);
    expiresAt.setTime(expiresAt.getTime() + 10000);

    expect(Result.unwrap(await result).getExpiresAt()).toEqual(expected);
  });

  it('delegates active-session checks to the repository', async () => {
    const sessionID = generateDummyID<Session>();
    const error = new Error('Connection lost');
    vi.mocked(repository.verify).mockResolvedValueOnce(Result.err(error));

    expect(Result.unwrapErr(await service.verify(accountID, sessionID))).toBe(
      error,
    );
    expect(repository.verify).toHaveBeenCalledExactlyOnceWith(
      accountID,
      sessionID,
    );
  });

  it('passes the current and target sessions to single-session revocation', async () => {
    const currentSessionID = generateDummyID<Session>();
    const targetSessionID = generateDummyID<Session>();

    expect(
      Result.isOk(
        await service.revokeSingleSession(
          owner,
          accountID,
          currentSessionID,
          targetSessionID,
        ),
      ),
    ).toBe(true);
    expect(repository.revokeSingleSession).toHaveBeenCalledExactlyOnceWith(
      accountID,
      currentSessionID,
      targetSessionID,
    );
  });

  it.each([
    [
      'another account',
      { kind: 'account', accountId: generateDummyID<Account>() },
    ],
    ['an anonymous principal', { kind: 'anonymous' }],
  ] satisfies [string, Principal<AccountID>][])(
    'rejects revocation by %s without touching the repository',
    async (_, principal) => {
      const sessionID = generateDummyID<Session>();

      const single = await service.revokeSingleSession(
        principal,
        accountID,
        sessionID,
        sessionID,
      );
      const all = await service.revokeAccountAllSessions(
        principal,
        accountID,
        sessionID,
      );

      expect(Result.unwrapErr(single)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(Result.unwrapErr(all)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(repository.revokeSingleSession).not.toHaveBeenCalled();
      expect(repository.revokeAccountAllSessions).not.toHaveBeenCalled();
    },
  );
});
