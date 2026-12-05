import { Result } from '@mikuroxina/mini-fn';
import * as jose from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { MockClock, SnowflakeIDGenerator } from '../../internal/id/mod.ts';
import { Argon2idPasswordEncoder } from '../../internal/password/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import type { SessionRepository } from '../model/repository.ts';
import { generateDummyAccount } from '../testData/testData.ts';
import { AuthenticateService } from './authenticate.ts';
import { AuthenticationTokenService } from './authenticationTokenService.ts';
import { SessionService } from './session.ts';

describe('AuthenticateService', () => {
  it('Generate valid token', async () => {
    const encoder = new Argon2idPasswordEncoder();
    const passphraseHash = await encoder.encodePassword(
      'じゃすた・いぐざんぽぅ',
    );

    const accountRepository = new InMemoryAccountRepository();
    await accountRepository.create(
      generateDummyAccount({ mail: 'test@example.com', passphraseHash }),
    );

    const authenticationTokenService = await AuthenticationTokenService.new(
      new MockClock(new Date()),
    );

    const clock = new MockClock(new Date());
    const sessionRepository: SessionRepository = {
      create: vi.fn(async () => Result.ok(undefined)),
      verify: vi.fn(async () => Result.ok(undefined)),
      revokeSingleSession: vi.fn(async () => Result.ok(undefined)),
      revokeAccountAllSessions: vi.fn(async () => Result.ok(undefined)),
    };

    const service = new AuthenticateService({
      accountRepository: accountRepository,
      authenticationTokenService: authenticationTokenService,
      passwordEncoder: encoder,
      sessionService: new SessionService(
        sessionRepository,
        new SnowflakeIDGenerator(0, clock),
        clock,
      ),
      clock,
    });

    const result = Result.unwrap(
      await service.handle('test@example.com', 'じゃすた・いぐざんぽぅ'),
    );
    expect(Result.isOk(await authenticationTokenService.verify(result))).toBe(
      true,
    );

    // The session stored in the repository is the one both tokens refer to.
    const sessions = vi
      .mocked(sessionRepository.create)
      .mock.calls.map(([session]) => session);
    const access = jose.decodeJwt(result);
    const refresh = jose.decodeJwt(access.refreshToken as string);
    expect(sessions.map((s) => s.getID())).toStrictEqual([access.sid]);
    expect(refresh.sid).toBe(access.sid);
    expect(
      sessions.map((s) => Math.floor(s.getExpiresAt().getTime() / 1000)),
    ).toStrictEqual([refresh.exp]);
  });
});
