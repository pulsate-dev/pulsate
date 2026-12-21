import { describe, expect, it } from 'vitest';

import { INVALID_CAPTCHA_TOKEN } from '../stubs/captcha.ts';
import {
  CAPTCHA_TOKEN,
  createAccount,
  errorOf,
  PASSPHRASE,
  request,
  signUp,
  summarize,
  verifyTokenOf,
} from './helpers.ts';

const body = (overrides: Record<string, unknown> = {}) => ({
  name: 'alice',
  email: 'alice@example.com',
  passphrase: PASSPHRASE,
  captcha_token: CAPTCHA_TOKEN,
  ...overrides,
});

// each case is one rule of the passphrase specification; the sequence cases use the characters the schema excludes
const invalidSequences = [
  ['a space', 'pass word-1234'],
  ['a tab', 'pass\tword-1234'],
  ['a full-width space', 'pass\u3000word-1234'],
  ['a newline', 'pass\nword-1234'],
  ['a null character', 'pass\u0000word-1234'],
  ['a lone surrogate', 'password-\ud800-1234'],
  ['more than 512 characters', 'a1'.repeat(257)],
] as const;

const vulnerablePassphrases = [
  ['fewer than 8 characters', 'abc-123'],
  ['fewer than 8 characters counted as code points', '😀😀😀😀😀😀😀'],
  ['a single repeated character', 'aaaaaaaaaaaa'],
] as const;

const create = async (overrides: Record<string, unknown> = {}) =>
  summarize(await request('POST', '/v0/accounts', { body: body(overrides) }));

describe('POST /v0/accounts', () => {
  it('returns the created account', async () => {
    expect(await create()).toStrictEqual({
      status: 200,
      body: {
        id: expect.any(String),
        name: 'alice',
        email: 'alice@example.com',
      },
    });
  });

  it('rejects an email already in use', async () => {
    await createAccount('alice');

    expect(await create({ name: 'bob' })).toStrictEqual(
      errorOf(409, 'EMAIL_IN_USE'),
    );
  });

  it('rejects a name already in use', async () => {
    await createAccount('alice');

    expect(await create({ email: 'other@example.com' })).toStrictEqual(
      errorOf(409, 'ACCOUNT_NAME_IN_USE'),
    );
  });

  it.each(invalidSequences)(
    'rejects a passphrase containing %s',
    async (_, passphrase) => {
      expect(await create({ passphrase })).toStrictEqual(
        errorOf(400, 'INVALID_SEQUENCE'),
      );
    },
  );

  it.each(vulnerablePassphrases)(
    'rejects a passphrase with %s',
    async (_, passphrase) => {
      expect(await create({ passphrase })).toStrictEqual(
        errorOf(400, 'VULNERABLE_PASSPHRASE'),
      );
    },
  );

  it('accepts a passphrase of 8 code points', async () => {
    expect((await create({ passphrase: '🍎🍊🍋🍇🍓🍒🍑🥝' })).status).toBe(200);
  });

  it('rejects a request without a required field', async () => {
    const res = await create({ email: undefined });

    expect(res.status).toBe(400);
  });

  it('rejects a request failing CAPTCHA verification', async () => {
    expect(
      await create({ captcha_token: INVALID_CAPTCHA_TOKEN }),
    ).toStrictEqual(errorOf(400, 'YOU_ARE_BOT'));
  });
});

describe('POST /v0/accounts/:name/verify_email', () => {
  const verify = async (name: string, token: string) =>
    request('POST', `/v0/accounts/${name}/verify_email`, { body: { token } });

  it('verifies with the issued token', async () => {
    const account = await signUp('alice');

    const res = await verify('alice', await verifyTokenOf(account.id));

    expect(res.status).toBe(204);
  });

  it('rejects a wrong token', async () => {
    await signUp('alice');

    const res = await verify('alice', 'wrong-token');

    expect(await summarize(res)).toStrictEqual(errorOf(400, 'INVALID_TOKEN'));
  });

  it('returns 404 for an unknown account', async () => {
    const res = await verify('nobody', 'wrong-token');

    expect(await summarize(res)).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });
});

describe('POST /v0/accounts/:name/resend_verify_email', () => {
  const resend = async (name: string) =>
    request('POST', `/v0/accounts/${name}/resend_verify_email`, {
      body: { captcha_token: CAPTCHA_TOKEN },
    });

  it('resends to an unverified account', async () => {
    await signUp('alice');

    expect((await resend('alice')).status).toBe(204);
  });

  it('rejects a verified account', async () => {
    await createAccount('alice');

    expect(await summarize(await resend('alice'))).toStrictEqual(
      errorOf(400, 'ACCOUNT_ALREADY_VERIFIED'),
    );
  });

  it('returns 404 for an unknown account', async () => {
    expect(await summarize(await resend('nobody'))).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });
});
