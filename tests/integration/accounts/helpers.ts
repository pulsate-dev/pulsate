import { expect } from 'vitest';

import { prismaClient } from '../../../pkg/adaptors/prisma.ts';
import { app } from '../../../pkg/app.ts';

export const PASSPHRASE = 'Correct-Horse-Battery-9';
export const CAPTCHA_TOKEN = 'dummy-captcha-token';

export const request = async (
  method: string,
  path: string,
  { body, token }: { body?: unknown; token?: string } = {},
) =>
  app.request(path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Status and body together, so that a failed assertion shows both. */
export const summarize = async (res: Response) => {
  const text = await res.text();
  return {
    status: res.status,
    body:
      text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text,
  };
};

export const errorOf = (status: number, error: string) => ({
  status,
  body: { error },
});

export const signUp = async (name: string) => {
  const email = `${name}@example.com`;
  const res = await request('POST', '/v0/accounts', {
    body: {
      name,
      email,
      passphrase: PASSPHRASE,
      captcha_token: CAPTCHA_TOKEN,
    },
  });
  expect(res.status).toBe(200);
  const { id } = (await res.json()) as { id: string };
  return { id, name, email };
};

/** The token is only delivered by mail, so it is read from the database. */
export const verifyTokenOf = async (accountId: string) => {
  const rows = await prismaClient.$queryRaw<{ token: string }[]>`
    SELECT token FROM account_verify_token WHERE account_id = ${accountId}
  `;
  return rows[0]?.token ?? '';
};

export const login = async (email: string, passphrase = PASSPHRASE) =>
  request('POST', '/v0/login', {
    body: { email, passphrase, captcha_token: CAPTCHA_TOKEN },
  });

export const tokensOf = async (email: string, passphrase = PASSPHRASE) => {
  const res = await login(email, passphrase);
  expect(res.status).toBe(200);
  return (await res.json()) as {
    authorization_token: string;
    refresh_token: string;
  };
};

export const tokenOf = async (email: string, passphrase = PASSPHRASE) =>
  (await tokensOf(email, passphrase)).authorization_token;

export const createAccount = async (name: string) => {
  const account = await signUp(name);
  const res = await request('POST', `/v0/accounts/${name}/verify_email`, {
    body: { token: await verifyTokenOf(account.id) },
  });
  expect(res.status).toBe(204);
  return { ...account, token: await tokenOf(account.email) };
};

/**
 * No API grants privileges, so the role column is updated directly.
 * The value 1 is not documented: it was chosen by observing that it may freeze accounts.
 */
export const createPrivilegedAccount = async (name: string) => {
  const account = await createAccount(name);
  await prismaClient.$executeRaw`
    UPDATE account SET role = 1 WHERE id = ${account.id}
  `;
  return { ...account, token: await tokenOf(account.email) };
};

/** No API uploads media, so the row is inserted directly. */
export const createMedium = async (authorId: string) => {
  const id = `${authorId}1`;
  const url = `https://media.example.com/${id}.png`;
  await prismaClient.$executeRaw`
    INSERT INTO medium (id, name, mime, author_id, url, hash, nsfw, "thumbnailUrl", created_at)
    VALUES (${id}, 'image.png', 'image/png', ${authorId}, ${url}, 'hash', false, ${url}, now())
  `;
  return { id, url };
};

/** Reads by ID, so that other tests do not depend on the lookup by name. */
export const getAccount = async (id: string, token?: string) => {
  const res = await request('GET', `/v0/accounts/${id}`, { token });
  expect(res.status).toBe(200);
  return (await res.json()) as Record<string, unknown>;
};
