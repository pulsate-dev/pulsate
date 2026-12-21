import { describe, expect, it } from 'vitest';

import {
  CAPTCHA_TOKEN,
  createAccount,
  errorOf,
  PASSPHRASE,
  request,
  summarize,
} from './helpers.ts';

const register = async (overrides: Record<string, unknown> = {}) =>
  summarize(
    await request('POST', '/v0/accounts', {
      body: {
        name: 'alice',
        email: 'alice@example.com',
        passphrase: PASSPHRASE,
        captcha_token: CAPTCHA_TOKEN,
        ...overrides,
      },
    }),
  );

describe('request validation failures', () => {
  describe('POST /v0/accounts', () => {
    it.each([
      [
        'a name over 64 characters',
        { name: 'a'.repeat(65) },
        'TOO_LONG_ACCOUNT_NAME',
      ],
      ['an empty name', { name: '' }, 'INVALID_ACCOUNT_NAME'],
      ['a malformed email', { email: 'not-an-email' }, 'INVALID_SEQUENCE'],
      [
        'a passphrase under 8 characters',
        { passphrase: 'a'.repeat(7) },
        'VULNERABLE_PASSPHRASE',
      ],
      [
        'a passphrase over 512 characters',
        { passphrase: 'a'.repeat(513) },
        'INVALID_SEQUENCE',
      ],
    ])('maps %s to its domain error', async (_, overrides, code) => {
      expect(await register(overrides)).toStrictEqual(errorOf(400, code));
    });

    it('returns 500 when a failure has no domain error', async () => {
      expect(await register({ email: undefined })).toStrictEqual(
        errorOf(500, 'INTERNAL_ERROR'),
      );
    });
  });

  describe('PATCH /v0/accounts/:name', () => {
    it.each([
      ['a malformed email', { email: 'not-an-email' }, 'INVALID_SEQUENCE'],
      [
        'a passphrase under 8 characters',
        { passphrase: 'a'.repeat(7) },
        'VULNERABLE_PASSPHRASE',
      ],
      [
        'a passphrase over 512 characters',
        { passphrase: 'a'.repeat(513) },
        'INVALID_SEQUENCE',
      ],
    ])('maps %s to its domain error', async (_, overrides, code) => {
      const account = await createAccount('alice');

      const res = await request('PATCH', '/v0/accounts/alice', {
        body: { bio: '', ...overrides },
        token: account.token,
      });

      expect(await summarize(res)).toStrictEqual(errorOf(400, code));
    });
  });

  describe('POST /v0/login', () => {
    it.each([
      ['a passphrase under 8 characters', { passphrase: 'a'.repeat(7) }],
      ['a passphrase over 512 characters', { passphrase: 'a'.repeat(513) }],
      ['a malformed email', { email: 'not-an-email' }],
    ])('does not reveal the rule for %s', async (_, overrides) => {
      const res = await request('POST', '/v0/login', {
        body: {
          email: 'alice@example.com',
          passphrase: PASSPHRASE,
          captcha_token: CAPTCHA_TOKEN,
          ...overrides,
        },
      });

      expect(await summarize(res)).toStrictEqual(
        errorOf(400, 'FAILED_TO_LOGIN'),
      );
    });
  });

  describe('account name in the path', () => {
    it.each([
      ['shorter than 3 characters', 'ab'],
      ['longer than 64 characters', 'a'.repeat(65)],
    ])('returns 404 for a name %s', async (_, name) => {
      const account = await createAccount('alice');

      const res = await request('POST', `/v0/accounts/${name}/follow`, {
        body: {},
        token: account.token,
      });

      expect(await summarize(res)).toStrictEqual(
        errorOf(404, 'ACCOUNT_NOT_FOUND'),
      );
    });
  });
});
