import { Option, Result } from '@mikuroxina/mini-fn';
import * as jose from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { MockClock, SnowflakeIDGenerator } from '../../internal/id/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryFrozenAccountRepository } from '../adaptor/repository/dummy/frozenAccount.ts';
import type { Account } from '../model/account.ts';
import {
  AccountAuthenticationTokenInvalidError,
  AccountLoginRejectedError,
} from '../model/errors.ts';
import type { FrozenAccount } from '../model/frozenAccount.ts';
import type { SessionRepository } from '../model/repository.ts';
import { AccountSessionInvalidError } from '../model/session.errors.ts';
import {
  generateDummyAccount,
  generateDummyFrozenAccount,
} from '../testData/testData.ts';
import { AuthenticationTokenService } from './authenticationTokenService.ts';
import { RefreshService } from './refresh.ts';
import { SessionService } from './session.ts';

const setUp = async (
  account: Account,
  registered = true,
  frozen: FrozenAccount[] = [],
) => {
  const accountRepository = new InMemoryAccountRepository();
  if (registered) {
    await accountRepository.create(account);
  }

  const clock = new MockClock(new Date());
  const authenticationTokenService =
    await AuthenticationTokenService.new(clock);
  const sessionRepository: SessionRepository = {
    create: vi.fn(async () => Result.ok(undefined)),
    verify: vi.fn(async () => Result.ok(undefined)),
    revokeSingleSession: vi.fn(async () => Result.ok(undefined)),
    revokeAccountAllSessions: vi.fn(async () => Result.ok(undefined)),
    forceRevokeAccountAllSessions: vi.fn(async () => Result.ok(undefined)),
  };

  const service = new RefreshService({
    accountRepository,
    frozenAccountRepository: new InMemoryFrozenAccountRepository(frozen),
    authenticationTokenService,
    sessionService: new SessionService(
      sessionRepository,
      new SnowflakeIDGenerator(0, clock),
      clock,
    ),
  });

  const { accessToken, refreshToken } = Option.unwrap(
    await authenticationTokenService.generate(
      account.getID(),
      account.getName(),
      'sid-1',
      new Date(Date.now() + 1000 * 60 * 60),
    ),
  );

  return { service, sessionRepository, accessToken, refreshToken };
};

describe('RefreshService', () => {
  it('issues an access token for the session of the refresh token', async () => {
    const account = generateDummyAccount();
    const { service, sessionRepository, refreshToken } = await setUp(account);

    const result = Result.unwrap(await service.handle(refreshToken));

    expect(jose.decodeJwt(result)).toMatchObject({
      sub: account.getID(),
      sid: 'sid-1',
    });
    expect(sessionRepository.verify).toHaveBeenCalledWith(
      account.getID(),
      'sid-1',
    );
  });

  it('rejects a revoked session', async () => {
    const { service, sessionRepository, refreshToken } = await setUp(
      generateDummyAccount(),
    );
    vi.mocked(sessionRepository.verify).mockResolvedValue(
      Result.err(new AccountSessionInvalidError('revoked', { cause: null })),
    );

    const result = await service.handle(refreshToken);

    expect(Result.unwrapErr(result)).toBeInstanceOf(AccountSessionInvalidError);
  });

  it('rejects a frozen account', async () => {
    const { service, sessionRepository, refreshToken } = await setUp(
      generateDummyAccount({ frozen: 'frozen' }),
    );
    // Freezing revokes the session as well.
    vi.mocked(sessionRepository.verify).mockResolvedValue(
      Result.err(new AccountSessionInvalidError('revoked', { cause: null })),
    );

    const result = await service.handle(refreshToken);

    expect(Result.unwrapErr(result)).toBeInstanceOf(AccountLoginRejectedError);
  });

  it('rejects a separated frozen account', async () => {
    const account = generateDummyAccount();
    const { service, refreshToken } = await setUp(account, false, [
      generateDummyFrozenAccount(account),
    ]);

    const result = await service.handle(refreshToken);

    expect(Result.unwrapErr(result)).toBeInstanceOf(AccountLoginRejectedError);
  });

  it('rejects a token of an account that does not exist', async () => {
    const { service, refreshToken } = await setUp(
      generateDummyAccount(),
      false,
    );

    const result = await service.handle(refreshToken);

    expect(Result.unwrapErr(result)).toBeInstanceOf(
      AccountAuthenticationTokenInvalidError,
    );
  });
});
