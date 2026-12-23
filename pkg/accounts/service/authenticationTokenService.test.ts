import { Option, Result } from '@mikuroxina/mini-fn';
import * as jose from 'jose';
import { describe, expect, it } from 'vitest';

import { MockClock } from '../../internal/id/mod.ts';
import {
  AccountAuthenticationTokenExpiredError,
  AccountAuthenticationTokenInvalidError,
} from '../model/errors.ts';
import {
  AuthenticationTokenService,
  type RefreshToken,
} from './authenticationTokenService.ts';

const expiry = () => new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);

const setUp = async (now: Date = new Date()) => {
  const service = await AuthenticationTokenService.new(new MockClock(now));
  const tokens = Option.unwrap(
    await service.generate('314', '628', 'sid-1', expiry()),
  );
  return { service, ...tokens };
};

describe('AuthenticationTokenService', () => {
  it('verify JWT Token', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date()),
    );
    const token = await service.generate('', '', 'sid', expiry());

    expect(
      Result.isOk(await service.verify(Option.unwrap(token).accessToken)),
    ).toBe(true);
  });

  it('if token expired', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date('2022-01-01T00:00:00Z')),
    );
    const expired = await service.generate('', '', 'sid', expiry());

    expect(
      Result.isOk(await service.verify(Option.unwrap(expired).accessToken)),
    ).toBe(false);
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
    ).accessToken;
    const symmetric = await new jose.SignJWT({ sid: 'sid' })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode('0123456789abcdef0123456789abcdef'));

    for (const token of [foreign, symmetric]) {
      expect(Result.unwrapErr(await service.verify(token))).toBeInstanceOf(
        AccountAuthenticationTokenInvalidError,
      );
    }
  });

  it('verify: rejects a refresh token', async () => {
    const { service, refreshToken } = await setUp();

    expect(Result.unwrapErr(await service.verify(refreshToken))).toBeInstanceOf(
      AccountAuthenticationTokenInvalidError,
    );
  });

  it('generate: the access token does not contain the refresh token', async () => {
    const { accessToken } = await setUp();

    expect(jose.decodeJwt(accessToken)).not.toHaveProperty('refreshToken');
  });

  it('generate: the refresh token expires with the session', async () => {
    const sessionExpiresAt = new Date('2026-01-10T00:00:00Z');
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date('2026-01-01T00:00:00Z')),
    );

    const { accessToken, refreshToken } = Option.unwrap(
      await service.generate('314', '628', 'sid-1', sessionExpiresAt),
    );

    expect(jose.decodeJwt(accessToken).sid).toBe('sid-1');
    expect(jose.decodeJwt(refreshToken).sid).toBe('sid-1');
    expect(jose.decodeJwt(refreshToken).exp).toBe(
      sessionExpiresAt.getTime() / 1000,
    );
  });

  it('generate/renew: access token never outlives the session', async () => {
    // jose verifies against the real clock, so the session must be live now.
    const now = new Date();
    now.setMilliseconds(0);
    const sessionExpiresAt = new Date(now.getTime() + 1000 * 60 * 5);
    const service = await AuthenticationTokenService.new(new MockClock(now));

    const { accessToken, refreshToken } = Option.unwrap(
      await service.generate('314', '628', 'sid-1', sessionExpiresAt),
    );
    const renewed = Result.unwrap(await service.renewAuthToken(refreshToken));

    const expected = sessionExpiresAt.getTime() / 1000;
    expect(jose.decodeJwt(accessToken).exp).toBe(expected);
    expect(jose.decodeJwt(renewed).exp).toBe(expected);
  });

  it('renew: issues an access token of the same account and session', async () => {
    const { service, refreshToken } = await setUp();

    const renewed = Result.unwrap(await service.renewAuthToken(refreshToken));

    expect(Result.isOk(await service.verify(renewed))).toBe(true);
    expect(jose.decodeJwt(renewed)).toMatchObject({
      sub: '314',
      accountName: '628',
      sid: 'sid-1',
    });
  });

  it('renew: rejects an access token', async () => {
    const { service, accessToken } = await setUp();

    expect(
      Result.unwrapErr(
        await service.renewAuthToken(accessToken as string as RefreshToken),
      ),
    ).toBeInstanceOf(AccountAuthenticationTokenInvalidError);
  });

  it('renew: if the refresh token is expired, it should return error', async () => {
    const service = await AuthenticationTokenService.new(
      new MockClock(new Date('2022-01-01T00:00:00Z')),
    );
    const { refreshToken } = Option.unwrap(
      await service.generate('314', '628', 'sid', new Date('2022-02-01')),
    );

    const result = await service.renewAuthToken(refreshToken);

    expect(Result.unwrapErr(result)).toBeInstanceOf(
      AccountAuthenticationTokenExpiredError,
    );
  });

  it('inspect: returns account ID and session ID of a refresh token', async () => {
    const { service, refreshToken } = await setUp();

    expect(Result.unwrap(await service.inspect(refreshToken))).toStrictEqual({
      accountID: '314',
      sessionID: 'sid-1',
    });
  });
});
