import { Option, Result } from '@mikuroxina/mini-fn';
import * as jose from 'jose';
import { describe, expect, it, vi } from 'vitest';

import { MockClock } from '../../internal/id/mod.ts';
import { AccountAuthenticationTokenInvalidError } from '../model/errors.ts';
import {
  type AuthenticationToken,
  AuthenticationTokenService,
} from './authenticationTokenService.ts';

const expiry = () => new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);

// The signing key is private, so a token pairing foreign claims is built unsigned
// and signature verification is stubbed out to isolate the claim consistency checks.
const mixTokens = (
  service: AuthenticationTokenService,
  access: AuthenticationToken,
  refreshSource: AuthenticationToken,
): AuthenticationToken => {
  vi.spyOn(service, 'verify').mockResolvedValue(Result.ok(undefined));
  const { sub, sid } = jose.decodeJwt(access);
  return new jose.UnsecuredJWT({
    sub,
    sid,
    refreshToken: jose.decodeJwt(refreshSource).refreshToken,
  }).encode() as AuthenticationToken;
};

describe('AuthenticationTokenService', () => {
  it('verify JWT Token', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date()),
    );
    const token = await service.generate('', '', 'sid', expiry());

    expect(Result.isOk(await service.verify(Option.unwrap(token)))).toBe(true);
  });

  it('if token expired', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date('2022-01-01T00:00:00Z')),
    );
    const expired = await service.generate('', '', 'sid', expiry());

    expect(Result.isOk(await service.verify(Option.unwrap(expired)))).toBe(
      false,
    );
  });

  it.each([
    ['not a JWT', 'broken-token'],
    ['an undecodable JWT', 'a.b.c'],
    [
      'an unsigned JWT',
      new jose.UnsecuredJWT({ sub: '314', sid: 'sid' }).encode(),
    ],
  ])('verify: rejects %s as invalid', async (_, token) => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date()),
    );

    expect(Result.unwrapErr(await service.verify(token))).toBeInstanceOf(
      AccountAuthenticationTokenInvalidError,
    );
  });

  it('verify: rejects a token signed by another key or algorithm as invalid', async () => {
    const clock = new MockClock(new Date());
    const service = await AuthenticationTokenService.new(clock);
    const otherKey = await AuthenticationTokenService.new(clock);
    const foreign = Option.unwrap(
      await otherKey.generate('314', '628', 'sid', expiry()),
    );
    const symmetric = await new jose.SignJWT({ sid: 'sid' })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode('0123456789abcdef0123456789abcdef'));

    for (const token of [foreign, symmetric]) {
      expect(Result.unwrapErr(await service.verify(token))).toBeInstanceOf(
        AccountAuthenticationTokenInvalidError,
      );
    }
  });

  it('renew: if token is valid, it should return a new token', async () => {
    const clock = new Date();
    const service = await AuthenticationTokenService.new(new MockClock(clock));
    const token = await service.generate('314', '628', 'sid', expiry());

    const { refreshToken: oldRefreshToken, ...oldPayload } = jose.decodeJwt(
      Option.unwrap(token),
    );

    clock.setSeconds(clock.getMinutes() + 1);
    const renewed = await service.renewAuthToken(Option.unwrap(token));
    try {
      const { refreshToken: newRefreshToken, ...newPayload } = jose.decodeJwt(
        Result.unwrap(renewed),
      );

      // renewed token must be valid token
      expect(Result.isOk(await service.verify(Result.unwrap(renewed)))).toBe(
        true,
      );

      expect(oldPayload).not.toStrictEqual(newPayload);
      expect(oldRefreshToken).toStrictEqual(newRefreshToken);
    } catch (e) {
      expect(e).toBe(null);
    }
  });

  it('renew: if authToken is expired, it should return error', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date('2022-01-01T00:00:00Z')),
    );
    const expired = await service.generate('314', '628', 'sid', expiry());

    const result = await service.renewAuthToken(Option.unwrap(expired));
    expect(Result.isErr(result)).toBe(true);
  });

  it('generate: both tokens carry the same sid and the refresh token expires with the session', async () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const sessionExpiresAt = new Date('2026-01-10T00:00:00Z');
    const service = await AuthenticationTokenService.new(new MockClock(now));

    const token = Option.unwrap(
      await service.generate('314', '628', 'sid-1', sessionExpiresAt),
    );
    const access = jose.decodeJwt(token);
    const refresh = jose.decodeJwt(access.refreshToken as string);

    expect(access.sid).toBe('sid-1');
    expect(refresh.sid).toBe('sid-1');
    expect(refresh.exp).toBe(sessionExpiresAt.getTime() / 1000);
  });

  it('generate/renew: access token never outlives the session', async () => {
    // jose verifies against the real clock, so the session must be live now.
    const now = new Date();
    now.setMilliseconds(0);
    const sessionExpiresAt = new Date(now.getTime() + 1000 * 60 * 5);
    const service = await AuthenticationTokenService.new(new MockClock(now));

    const token = Option.unwrap(
      await service.generate('314', '628', 'sid-1', sessionExpiresAt),
    );
    const renewed = Result.unwrap(await service.renewAuthToken(token));

    const expected = sessionExpiresAt.getTime() / 1000;
    expect(jose.decodeJwt(token).exp).toBe(expected);
    expect(jose.decodeJwt(renewed).exp).toBe(expected);
  });

  it('renew: keeps the sid and the refresh token', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date()),
    );
    const token = Option.unwrap(
      await service.generate('314', '628', 'sid-1', expiry()),
    );

    const renewed = Result.unwrap(await service.renewAuthToken(token));

    const { sid, refreshToken, sub } = jose.decodeJwt(renewed);
    expect(sid).toBe('sid-1');
    expect(sub).toBe('314');
    expect(refreshToken).toBe(jose.decodeJwt(token).refreshToken);
  });

  it('inspect: returns account ID and session ID', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date()),
    );
    const token = Option.unwrap(
      await service.generate('314', '628', 'sid-1', expiry()),
    );

    expect(Result.unwrap(await service.inspect(token))).toStrictEqual({
      accountID: '314',
      sessionID: 'sid-1',
    });
  });

  it('inspect: rejects an access token paired with a refresh token of another session', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date()),
    );
    const a = Option.unwrap(
      await service.generate('314', '628', 'sid-1', expiry()),
    );
    const b = Option.unwrap(
      await service.generate('314', '628', 'sid-2', expiry()),
    );
    const mixed = mixTokens(service, a, b);

    expect(Result.isErr(await service.inspect(mixed))).toBe(true);
  });

  it('inspect: rejects an access token paired with a refresh token of another account', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date()),
    );
    const a = Option.unwrap(
      await service.generate('314', '628', 'sid-1', expiry()),
    );
    const b = Option.unwrap(
      await service.generate('159', '628', 'sid-1', expiry()),
    );
    const mixed = mixTokens(service, a, b);

    expect(Result.isErr(await service.inspect(mixed))).toBe(true);
  });
});
