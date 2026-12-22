import { beforeEach, describe, expect, it } from 'vitest';

import {
  createAccount,
  createPrivilegedAccount,
  errorOf,
  login,
  request,
  summarize,
} from './helpers.ts';

type Account = Awaited<ReturnType<typeof createAccount>>;

let admin: Account;
let alice: Account;
let bob: Account;

beforeEach(async () => {
  admin = await createPrivilegedAccount('admin');
  alice = await createAccount('alice');
  bob = await createAccount('bob');
});

const moderate = async (
  method: 'PUT' | 'DELETE',
  name: string,
  kind: 'freeze' | 'silence',
  token: string,
) => request(method, `/v0/accounts/${name}/${kind}`, { token });

describe.each(['freeze', 'silence'] as const)('%s', (kind) => {
  it.each(['PUT', 'DELETE'] as const)(
    '%s returns 403 to a normal account',
    async (method) => {
      const res = await moderate(method, 'alice', kind, bob.token);

      expect(await summarize(res)).toStrictEqual(errorOf(403, 'NO_PERMISSION'));
    },
  );

  it.each(['PUT', 'DELETE'] as const)(
    '%s returns 404 for an unknown account',
    async (method) => {
      const res = await moderate(method, 'nobody', kind, admin.token);

      expect(await summarize(res)).toStrictEqual(
        errorOf(404, 'ACCOUNT_NOT_FOUND'),
      );
    },
  );

  it('can be set and unset by a privileged account', async () => {
    expect((await moderate('PUT', 'alice', kind, admin.token)).status).toBe(
      204,
    );
    expect((await moderate('DELETE', 'alice', kind, admin.token)).status).toBe(
      204,
    );
  });
});

describe('freeze twice', () => {
  it('returns 400 ALREADY_FROZEN for an account already frozen', async () => {
    await moderate('PUT', 'alice', 'freeze', admin.token);

    const res = await moderate('PUT', 'alice', 'freeze', admin.token);

    expect(await summarize(res)).toStrictEqual(errorOf(400, 'ALREADY_FROZEN'));
  });
});

describe('freeze effects', () => {
  it('allows logging in again after unfreezing', async () => {
    await moderate('PUT', 'alice', 'freeze', admin.token);
    await moderate('DELETE', 'alice', 'freeze', admin.token);

    expect((await login(alice.email)).status).toBe(200);
  });
});
