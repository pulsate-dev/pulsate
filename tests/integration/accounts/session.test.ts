import { describe, expect, it } from 'vitest';
import {
  createAccount,
  createPrivilegedAccount,
  errorOf,
  login,
  request,
  summarize,
  tokensOf,
} from './helpers.ts';

const refresh = async (refreshToken: string) =>
  request('POST', '/v0/refresh', { body: { refresh_token: refreshToken } });

const unauthorized = errorOf(401, 'UNAUTHORIZED');

describe('POST /v0/login', () => {
  it('returns an authorization token and a refresh token', async () => {
    const account = await createAccount('alice');

    expect(await summarize(await login(account.email))).toStrictEqual({
      status: 200,
      body: {
        authorization_token: expect.any(String),
        refresh_token: expect.any(String),
      },
    });
  });

  it('rejects a wrong passphrase', async () => {
    const account = await createAccount('alice');

    const res = await login(account.email, 'Wrong-Horse-Battery-9');

    expect(await summarize(res)).toStrictEqual(errorOf(400, 'FAILED_TO_LOGIN'));
  });

  it('rejects an unknown email', async () => {
    const res = await login('nobody@example.com');

    expect(await summarize(res)).toStrictEqual(errorOf(400, 'FAILED_TO_LOGIN'));
  });

  it('rejects a frozen account', async () => {
    const admin = await createPrivilegedAccount('admin');
    const account = await createAccount('alice');
    await request('PUT', '/v0/accounts/alice/freeze', { token: admin.token });

    expect(await summarize(await login(account.email))).toStrictEqual(
      errorOf(403, 'YOU_ARE_FROZEN'),
    );
  });
});

describe('POST /v0/refresh', () => {
  it('returns a new authorization token', async () => {
    const account = await createAccount('alice');

    const { refresh_token } = await tokensOf(account.email);

    expect(await summarize(await refresh(refresh_token))).toStrictEqual({
      status: 200,
      body: { authorization_token: expect.any(String) },
    });
  });

  it('rejects a frozen account', async () => {
    const admin = await createPrivilegedAccount('admin');
    const account = await createAccount('alice');
    const { refresh_token } = await tokensOf(account.email);
    await request('PUT', '/v0/accounts/alice/freeze', { token: admin.token });

    expect(await summarize(await refresh(refresh_token))).toStrictEqual(
      errorOf(403, 'YOU_ARE_FROZEN'),
    );
  });

  it('rejects a request without a body', async () => {
    expect(await summarize(await request('POST', '/v0/refresh'))).toStrictEqual(
      errorOf(400, 'INVALID_TOKEN'),
    );
  });

  it('rejects a broken token', async () => {
    expect(await summarize(await refresh('broken-token'))).toStrictEqual(
      errorOf(400, 'INVALID_TOKEN'),
    );
  });
});

describe('authentication', () => {
  it('rejects the authorization token of a frozen account', async () => {
    const admin = await createPrivilegedAccount('admin');
    const account = await createAccount('alice');
    await request('PUT', '/v0/accounts/alice/freeze', { token: admin.token });

    const res = await request('GET', `/v0/accounts/${admin.id}/relationships`, {
      token: account.token,
    });

    expect(await summarize(res)).toStrictEqual(errorOf(401, 'UNAUTHORIZED'));
  });

  it('rejects a refresh token in place of an authorization token', async () => {
    const account = await createAccount('alice');
    const { refresh_token } = await tokensOf(account.email);

    const res = await request('DELETE', '/v0/sessions', {
      token: refresh_token,
    });

    expect(await summarize(res)).toStrictEqual(unauthorized);
  });
});

describe('DELETE /v0/sessions', () => {
  const revokeAll = async (token: string) =>
    request('DELETE', '/v0/sessions', { token });

  it('invalidates the current token', async () => {
    const account = await createAccount('alice');

    expect((await revokeAll(account.token)).status).toBe(204);
    expect(await summarize(await revokeAll(account.token))).toStrictEqual(
      unauthorized,
    );
  });

  it('invalidates refreshing', async () => {
    const account = await createAccount('alice');
    const { refresh_token } = await tokensOf(account.email);
    await revokeAll(account.token);

    expect(await summarize(await refresh(refresh_token))).toStrictEqual(
      errorOf(400, 'INVALID_TOKEN'),
    );
  });
});

describe('DELETE /v0/sessions/:sid', () => {
  // No API returns the session ID. The `sid` claim was found by observing the issued token.
  const sessionIdOf = (token: string) =>
    (
      JSON.parse(
        Buffer.from(token.split('.')[1] ?? '', 'base64url').toString(),
      ) as { sid: string }
    ).sid;

  it('invalidates the deleted session', async () => {
    const account = await createAccount('alice');
    const path = `/v0/sessions/${sessionIdOf(account.token)}`;

    const res = await request('DELETE', path, { token: account.token });

    expect(res.status).toBe(204);
    expect(
      await summarize(await request('DELETE', path, { token: account.token })),
    ).toStrictEqual(unauthorized);
  });
});
