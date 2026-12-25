import { Result } from '@mikuroxina/mini-fn';
import * as jose from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { MockClock, SnowflakeIDGenerator } from '../../internal/id/mod.ts';
import { Argon2idPasswordEncoder } from '../../internal/password/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryFrozenAccountRepository } from '../adaptor/repository/dummy/frozenAccount.ts';
import type { Account } from '../model/account.ts';
import {
  AccountAuthenticationFailedError,
  AccountLoginRejectedError,
} from '../model/errors.ts';
import type { FrozenAccount } from '../model/frozenAccount.ts';
import type { SessionRepository } from '../model/repository.ts';
import {
  generateDummyAccount,
  generateDummyFrozenAccount,
} from '../testData/testData.ts';
import { AuthenticateService } from './authenticate.ts';
import { AuthenticationTokenService } from './authenticationTokenService.ts';
import { SessionService } from './session.ts';

const PASSPHRASE = 'じゃすた・いぐざんぽぅ';

const setUp = async (accounts: Account[], frozen: FrozenAccount[] = []) => {
  const accountRepository = new InMemoryAccountRepository(accounts);

  const authenticationTokenService = await AuthenticationTokenService.new(
    new MockClock(new Date()),
  );

  const clock = new MockClock(new Date());
  const sessionRepository: SessionRepository = {
    create: vi.fn(async () => Result.ok(undefined)),
    verify: vi.fn(async () => Result.ok(undefined)),
    revokeSingleSession: vi.fn(async () => Result.ok(undefined)),
    revokeAccountAllSessions: vi.fn(async () => Result.ok(undefined)),
    forceRevokeAccountAllSessions: vi.fn(async () => Result.ok(undefined)),
  };

  const service = new AuthenticateService({
    accountRepository: accountRepository,
    frozenAccountRepository: new InMemoryFrozenAccountRepository(frozen),
    authenticationTokenService: authenticationTokenService,
    passwordEncoder: new Argon2idPasswordEncoder(),
    sessionService: new SessionService(
      sessionRepository,
      new SnowflakeIDGenerator(0, clock),
      clock,
    ),
    clock,
  });

  return { service, authenticationTokenService, sessionRepository };
};

describe('AuthenticateService', () => {
  it('Generate valid token', async () => {
    const { service, authenticationTokenService, sessionRepository } =
      await setUp([generateDummyAccount({ mail: 'test@example.com' })]);

    const result = Result.unwrap(
      await service.handle('test@example.com', PASSPHRASE),
    );
    expect(
      Result.isOk(await authenticationTokenService.verify(result.accessToken)),
    ).toBe(true);

    // The session stored in the repository is the one both tokens refer to.
    const sessions = vi
      .mocked(sessionRepository.create)
      .mock.calls.map(([session]) => session);
    const access = jose.decodeJwt(result.accessToken);
    const refresh = jose.decodeJwt(result.refreshToken);
    expect(sessions.map((s) => s.getID())).toStrictEqual([access.sid]);
    expect(refresh.sid).toBe(access.sid);
    expect(
      sessions.map((s) => Math.floor(s.getExpiresAt().getTime() / 1000)),
    ).toStrictEqual([refresh.exp]);
  });

  it('rejects a frozen account without creating a session', async () => {
    const { service, sessionRepository } = await setUp([
      generateDummyAccount({ mail: 'test@example.com', frozen: 'frozen' }),
    ]);

    const result = await service.handle('test@example.com', PASSPHRASE);

    expect(Result.unwrapErr(result)).toBeInstanceOf(AccountLoginRejectedError);
    expect(sessionRepository.create).not.toHaveBeenCalled();
  });

  it.each([
    ['the owner', PASSPHRASE, AccountLoginRejectedError],
    ['others', 'wrong passphrase', AccountAuthenticationFailedError],
  ])(
    'tells only the owner that a separated account is frozen: %s',
    async (_, passphrase, expected) => {
      const { service, sessionRepository } = await setUp(
        [],
        [
          generateDummyFrozenAccount(
            generateDummyAccount({ mail: 'test@example.com' }),
          ),
        ],
      );

      const result = await service.handle('test@example.com', passphrase);

      expect(Result.unwrapErr(result)).toBeInstanceOf(expected);
      expect(sessionRepository.create).not.toHaveBeenCalled();
    },
  );
});
