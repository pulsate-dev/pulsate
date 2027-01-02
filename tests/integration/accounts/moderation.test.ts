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

describe.each([
  ['PUT', 'freeze'],
  ['PUT', 'silence'],
  ['DELETE', 'silence'],
] as const)('%s %s', (method, kind) => {
  it('returns 403 to a normal account', async () => {
    const res = await moderate(method, 'alice', kind, bob.token);

    expect(await summarize(res)).toStrictEqual(errorOf(403, 'NO_PERMISSION'));
  });

  it('returns 404 for an unknown account', async () => {
    const res = await moderate(method, 'nobody', kind, admin.token);

    expect(await summarize(res)).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });

  it('can be done by a privileged account', async () => {
    const res = await moderate(method, 'alice', kind, admin.token);

    expect(res.status).toBe(204);
  });
});

describe('freeze twice', () => {
  it('returns 400 ALREADY_FROZEN for an account already frozen', async () => {
    await moderate('PUT', 'alice', 'freeze', admin.token);

    const res = await moderate('PUT', 'alice', 'freeze', admin.token);

    expect(await summarize(res)).toStrictEqual(errorOf(400, 'ALREADY_FROZEN'));
  });
});

describe('unfreeze', () => {
  it('is not provided', async () => {
    await moderate('PUT', 'alice', 'freeze', admin.token);

    const res = await moderate('DELETE', 'alice', 'freeze', admin.token);

    expect(res.status).toBe(404);
    expect(await summarize(await login(alice.email))).toStrictEqual(
      errorOf(403, 'YOU_ARE_FROZEN'),
    );
  });
});
