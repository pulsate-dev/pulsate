import { beforeEach, describe, expect, it } from 'vitest';

import {
  createAccount,
  createMedium,
  errorOf,
  getAccount,
  request,
  summarize,
} from './helpers.ts';

type Account = Awaited<ReturnType<typeof createAccount>>;

let alice: Account;
let bob: Account;

beforeEach(async () => {
  alice = await createAccount('alice');
  bob = await createAccount('bob');
});

describe.each(['avatar', 'header'] as const)('%s', (kind) => {
  const set = async (name: string, mediumId: string, token: string) =>
    request('POST', `/v0/accounts/${name}/${kind}`, {
      body: { medium_id: mediumId },
      token,
    });
  const unset = async (name: string, token: string) =>
    request('DELETE', `/v0/accounts/${name}/${kind}`, { token });

  it('sets and removes the image', async () => {
    const medium = await createMedium(alice.id);
    const before = (await getAccount(alice.id))[kind];

    expect((await set('alice', medium.id, alice.token)).status).toBe(204);
    expect((await getAccount(alice.id))[kind]).not.toBe(before);

    expect((await unset('alice', alice.token)).status).toBe(204);
    expect((await getAccount(alice.id))[kind]).toBe(before);
  });

  it('keeps the image when the same medium is set twice', async () => {
    const medium = await createMedium(alice.id);
    await set('alice', medium.id, alice.token);
    const afterFirst = (await getAccount(alice.id))[kind];

    const res = await set('alice', medium.id, alice.token);

    expect(await summarize(res)).toStrictEqual({ status: 204, body: '' });
    expect((await getAccount(alice.id))[kind]).toBe(afterFirst);
  });

  it('returns 403 when setting on another account', async () => {
    const medium = await createMedium(bob.id);

    const res = await set('alice', medium.id, bob.token);

    expect(await summarize(res)).toStrictEqual(errorOf(403, 'NO_PERMISSION'));
  });

  it('returns 403 when removing from another account', async () => {
    const medium = await createMedium(alice.id);
    await set('alice', medium.id, alice.token);

    const res = await unset('alice', bob.token);

    expect(await summarize(res)).toStrictEqual(errorOf(403, 'NO_PERMISSION'));
  });

  it('returns 404 for an unknown medium', async () => {
    const res = await set('alice', '1', alice.token);

    expect(await summarize(res)).toStrictEqual(errorOf(404, 'FILE_NOT_FOUND'));
  });

  it.each(['set', 'unset'])(
    'returns 404 when %s targets an unknown account',
    async (operation) => {
      const medium = await createMedium(alice.id);

      const res =
        operation === 'set'
          ? await set('nobody', medium.id, alice.token)
          : await unset('nobody', alice.token);

      expect(await summarize(res)).toStrictEqual(
        errorOf(404, 'ACCOUNT_NOT_FOUND'),
      );
    },
  );
});
