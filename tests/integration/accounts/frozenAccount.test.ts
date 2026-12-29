import { beforeEach, describe, expect, it } from 'vitest';
import {
  CAPTCHA_TOKEN,
  createAccount,
  createPrivilegedAccount,
  errorOf,
  login,
  PASSPHRASE,
  request,
  summarize,
  tokensOf,
} from './helpers.ts';

let alice: Awaited<ReturnType<typeof createAccount>>;
let refreshToken: string;

beforeEach(async () => {
  const admin = await createPrivilegedAccount('admin');
  alice = await createAccount('alice');
  refreshToken = (await tokensOf(alice.email)).refresh_token;
  const res = await request('PUT', '/v0/accounts/alice/freeze', {
    token: admin.token,
  });
  expect(res.status).toBe(204);
});

describe('a frozen account', () => {
  it('is not found', async () => {
    const res = await request('GET', `/v0/accounts/${alice.id}`);

    expect(await summarize(res)).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });

  it('cannot have its email verified', async () => {
    const res = await request('POST', '/v0/accounts/alice/verify_email', {
      body: { token: 'any-token' },
    });

    expect(await summarize(res)).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });

  it('cannot have its verification email resent', async () => {
    const res = await request(
      'POST',
      '/v0/accounts/alice/resend_verify_email',
      { body: { captcha_token: CAPTCHA_TOKEN } },
    );

    expect(await summarize(res)).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });

  it('cannot log in', async () => {
    expect(await summarize(await login(alice.email))).toStrictEqual(
      errorOf(403, 'YOU_ARE_FROZEN'),
    );
  });

  it('is not revealed to a login with a wrong passphrase', async () => {
    const res = await login(alice.email, 'wrong-passphrase-1');

    expect(await summarize(res)).toStrictEqual(errorOf(400, 'FAILED_TO_LOGIN'));
  });

  it('cannot refresh its token', async () => {
    const res = await request('POST', '/v0/refresh', {
      body: { refresh_token: refreshToken },
    });

    expect(await summarize(res)).toStrictEqual(errorOf(403, 'YOU_ARE_FROZEN'));
  });

  it.each([
    ['name', { email: 'other@example.com' }, 'ACCOUNT_NAME_IN_USE'],
    ['email', { name: 'bob' }, 'EMAIL_IN_USE'],
  ])('keeps its %s from being registered again', async (_, other, error) => {
    const res = await request('POST', '/v0/accounts', {
      body: {
        name: 'alice',
        email: alice.email,
        passphrase: PASSPHRASE,
        captcha_token: CAPTCHA_TOKEN,
        ...other,
      },
    });

    expect(await summarize(res)).toStrictEqual(errorOf(409, error));
  });

  it('keeps its email from being taken by an email change', async () => {
    const bob = await createAccount('bob');

    const res = await request('PATCH', '/v0/accounts/bob', {
      token: bob.token,
      body: { email: alice.email, bio: '' },
    });

    expect(await summarize(res)).toStrictEqual(errorOf(409, 'EMAIL_IN_USE'));
    expect((await login(bob.email)).status).toBe(200);
  });
});
