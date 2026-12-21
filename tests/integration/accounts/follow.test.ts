import { beforeEach, describe, expect, it } from 'vitest';

import {
  createAccount,
  errorOf,
  getAccount,
  request,
  summarize,
} from './helpers.ts';

type Account = Awaited<ReturnType<typeof createAccount>>;

// Shaped like a real ID, so that the request is not rejected for its format.
const UNKNOWN_ID = '100000000000000000';

let alice: Account;
let bob: Account;

beforeEach(async () => {
  alice = await createAccount('alice');
  bob = await createAccount('bob');
});

const follow = async (name: string) =>
  request('POST', `/v0/accounts/${name}/follow`, {
    body: {},
    token: alice.token,
  });
const unfollow = async (name: string) =>
  request('DELETE', `/v0/accounts/${name}/follow`, {
    body: {},
    token: alice.token,
  });
const list = async (id: string, kind: 'following' | 'follower') =>
  summarize(await request('GET', `/v0/accounts/${id}/${kind}`));

describe('POST /v0/accounts/:name/follow', () => {
  it('follows the account without a response body', async () => {
    const res = await follow('bob');

    expect(await summarize(res)).toStrictEqual({ status: 204, body: '' });
    expect(await getAccount(alice.id)).toMatchObject({ following_count: 1 });
    expect(await getAccount(bob.id)).toMatchObject({ followed_count: 1 });
  });

  it('rejects following twice', async () => {
    await follow('bob');

    expect(await summarize(await follow('bob'))).toStrictEqual(
      errorOf(403, 'ALREADY_FOLLOWING'),
    );
  });

  it('returns 404 for an unknown account', async () => {
    expect(await summarize(await follow('nobody'))).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });
});

describe('DELETE /v0/accounts/:name/follow', () => {
  it('removes the account from the lists and counts', async () => {
    await follow('bob');

    expect((await unfollow('bob')).status).toBe(204);

    expect(await list(alice.id, 'following')).toStrictEqual({
      status: 200,
      body: [],
    });
    expect(await list(bob.id, 'follower')).toStrictEqual({
      status: 200,
      body: [],
    });
    expect(await getAccount(alice.id)).toMatchObject({ following_count: 0 });
    expect(await getAccount(bob.id)).toMatchObject({ followed_count: 0 });
  });

  it('rejects unfollowing an account not followed', async () => {
    expect(await summarize(await unfollow('bob'))).toStrictEqual(
      errorOf(400, 'YOU_ARE_NOT_FOLLOWING'),
    );
  });

  it('returns 404 for an unknown account', async () => {
    expect(await summarize(await unfollow('nobody'))).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });
});

describe.each(['following', 'follower'] as const)(
  'GET /v0/accounts/:id/%s',
  (kind) => {
    it('returns an empty list without follows', async () => {
      expect(await list(alice.id, kind)).toStrictEqual({
        status: 200,
        body: [],
      });
    });

    it('returns 404 for an unknown ID', async () => {
      expect(await list(UNKNOWN_ID, kind)).toStrictEqual(
        errorOf(404, 'ACCOUNT_NOT_FOUND'),
      );
    });
  },
);

describe('GET /v0/accounts/:id/relationships', () => {
  const relationships = async (id: string, token: string) =>
    summarize(
      await request('GET', `/v0/accounts/${id}/relationships`, { token }),
    );
  const relationship = (
    id: string,
    isFollowing: boolean,
    isFollowed: boolean,
  ) => ({
    status: 200,
    body: {
      id,
      is_following: isFollowing,
      is_followed: isFollowed,
      is_follow_requesting: false,
    },
  });

  it('shows the relationship from the follower', async () => {
    await follow('bob');

    expect(await relationships(bob.id, alice.token)).toStrictEqual(
      relationship(bob.id, true, false),
    );
  });

  it('shows the relationship from the followed account', async () => {
    await follow('bob');

    expect(await relationships(alice.id, bob.token)).toStrictEqual(
      relationship(alice.id, false, true),
    );
  });

  it('returns 404 for an unknown ID', async () => {
    expect(await relationships(UNKNOWN_ID, alice.token)).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });
});
