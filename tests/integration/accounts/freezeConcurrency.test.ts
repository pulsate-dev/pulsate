import { beforeEach, describe, expect, it } from 'vitest';
import { prismaClient } from '../../../pkg/adaptors/prisma.ts';
import {
  CAPTCHA_TOKEN,
  createAccount,
  createMedium,
  createPrivilegedAccount,
  errorOf,
  login,
  PASSPHRASE,
  request,
  signUp,
  summarize,
  verifyTokenOf,
} from './helpers.ts';

type Account = Awaited<ReturnType<typeof createAccount>>;

let admin: Account;
let alice: Account;
let bob: Account;

beforeEach(async () => {
  [admin, alice, bob] = await Promise.all([
    createPrivilegedAccount('admin'),
    createAccount('alice'),
    createAccount('bob'),
  ]);
  await createMedium(alice.id);
  await prismaClient.note.createMany({
    data: [
      { id: '1', text: 'hi', authorId: alice.id },
      { id: '2', text: '', authorId: bob.id, renoteId: '1' },
      { id: 'quote', text: 'quote', authorId: bob.id, renoteId: '1' },
    ],
  });
});

const freeze = async (name: string, by = admin) =>
  request('PUT', `/v0/accounts/${name}/freeze`, { token: by.token });

const lockWaiters = async () => {
  const rows = await prismaClient.$queryRaw<{ count: bigint }[]>`
    SELECT count(*) FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'
  `;
  return Number(rows[0]?.count ?? 0);
};

const untilWaiting = (count: number) =>
  expect.poll(lockWaiters, { timeout: 4000, interval: 20 }).toBe(count);

/** Runs the callback in a transaction that stays open until `commit` is called. */
const openTransaction = async (
  run: (
    tx: Parameters<Parameters<typeof prismaClient.$transaction>[0]>[0],
  ) => Promise<unknown>,
) => {
  const ready = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const done = prismaClient.$transaction(
    async (tx) => {
      await run(tx);
      ready.resolve();
      await release.promise;
    },
    { timeout: 10_000 },
  );
  await Promise.race([ready.promise, done]);
  return {
    commit: async () => {
      release.resolve();
      await done;
    },
  };
};

/** Freezes alice, stopping after the account is deleted and before that is committed. */
const freezeHalfway = async () => {
  const blocker = await openTransaction(
    // The deletion of the account waits for this row to clear its reference.
    (tx) => tx.$queryRaw`SELECT id FROM note WHERE id = 'quote' FOR UPDATE`,
  );
  const response = freeze('alice');
  await untilWaiting(1);
  return {
    finish: async () => {
      await blocker.commit();
      expect((await response).status).toBe(204);
    },
  };
};

const expectNothingLeftOfAlice = async () => {
  const by = { authorId: alice.id };
  expect({
    account: await prismaClient.account.count({ where: { id: alice.id } }),
    frozen: await prismaClient.frozenAccount.count({ where: { id: alice.id } }),
    notes: await prismaClient.note.count({ where: by }),
    emptyNotes: await prismaClient.note.count({
      where: { text: '' },
    }),
    following: await prismaClient.following.count(),
    reactions: await prismaClient.reaction.count(),
    directNotes: await prismaClient.directNote.count(),
  }).toStrictEqual({
    account: 0,
    frozen: 1,
    notes: 0,
    emptyNotes: 0,
    following: 0,
    reactions: 0,
    directNotes: 0,
  });
};

// Requests of alice are refused once the sessions are revoked, so those already past that check are written directly.
const writes: [string, (tx: typeof prismaClient) => Promise<unknown>][] = [
  [
    'a note by the account',
    (tx) =>
      tx.note.create({ data: { id: '3', text: 'hi', authorId: alice.id } }),
  ],
  [
    'a renote of its note',
    (tx) =>
      tx.note.create({
        data: { id: '3', text: '', authorId: bob.id, renoteId: '1' },
      }),
  ],
  [
    'a note with only its medium',
    (tx) =>
      tx.note.create({
        data: {
          id: '3',
          text: '',
          authorId: bob.id,
          noteAttachment: { create: { mediumId: `${alice.id}1`, alt: '' } },
        },
      }),
  ],
  [
    'a follow by the account',
    (tx) => tx.following.create({ data: { fromId: alice.id, toId: bob.id } }),
  ],
  [
    'a follow to the account',
    (tx) => tx.following.create({ data: { fromId: bob.id, toId: alice.id } }),
  ],
  [
    'a reaction to its note',
    (tx) =>
      tx.reaction.create({
        data: {
          reactionId: '3',
          reactedById: bob.id,
          reactedToId: '1',
          body: '👍',
        },
      }),
  ],
  [
    'a direct note to the account',
    (tx) =>
      tx.directNote.create({
        data: { id: '3', text: 'hi', authorId: bob.id, recipientId: alice.id },
      }),
  ],
];

describe('writes that overlap a freeze', () => {
  it.each(writes)('deletes %s written just before it', async (_, write) => {
    const writing = await openTransaction((tx) =>
      write(tx as typeof prismaClient),
    );
    const response = freeze('alice');
    await untilWaiting(1);
    await writing.commit();

    expect((await response).status).toBe(204);
    await expectNothingLeftOfAlice();
  });

  it.each(writes)('refuses %s written during it', async (_, write) => {
    const freezing = await freezeHalfway();
    const written = write(prismaClient).then(
      () => 'written',
      () => 'refused',
    );
    await untilWaiting(2);
    await freezing.finish();

    expect(await written).toBe('refused');
    await expectNothingLeftOfAlice();
  });

  it('answers requests of others that depend on the account with an error', async () => {
    const freezing = await freezeHalfway();
    const responses = [
      request('POST', '/v0/accounts/alice/follow', { token: bob.token }),
      request('POST', '/v0/notes/1/reaction', {
        token: bob.token,
        body: { emoji: '👍' },
      }),
    ];
    await untilWaiting(1 + responses.length);
    await freezing.finish();

    for (const res of await Promise.all(responses)) {
      expect(res.ok).toBe(false);
    }
    await expectNothingLeftOfAlice();
  });
});

describe('the name and the mail address during a freeze', () => {
  const register = async (name: string, email: string) =>
    request('POST', '/v0/accounts', {
      body: {
        name,
        email,
        passphrase: PASSPHRASE,
        captcha_token: CAPTCHA_TOKEN,
      },
    });

  it('cannot be registered', async () => {
    const freezing = await freezeHalfway();
    const during = [
      await summarize(await register('alice', 'other@example.com')),
      await summarize(await register('other', alice.email)),
    ];
    await freezing.finish();

    expect(during).toStrictEqual([
      errorOf(409, 'ACCOUNT_NAME_IN_USE'),
      errorOf(409, 'EMAIL_IN_USE'),
    ]);
  });

  it('cannot be taken by an email change', async () => {
    const freezing = await freezeHalfway();
    const response = request('PATCH', '/v0/accounts/bob', {
      token: bob.token,
      body: { email: alice.email, bio: '' },
    });
    await untilWaiting(2);
    await freezing.finish();

    expect(await summarize(await response)).toStrictEqual(
      errorOf(409, 'EMAIL_IN_USE'),
    );
    expect((await login(bob.email)).status).toBe(200);
  });

  it('cannot be taken by verifying an account registered earlier', async () => {
    const carol = await signUp('carol');
    await prismaClient.account.update({
      where: { id: alice.id },
      data: { mail: carol.email },
    });
    const freezing = await freezeHalfway();
    const response = request('POST', '/v0/accounts/carol/verify_email', {
      body: { token: await verifyTokenOf(carol.id) },
    });
    await untilWaiting(2);
    await freezing.finish();

    expect((await response).ok).toBe(false);
    expect(
      await prismaClient.account.count({ where: { mail: carol.email } }),
    ).toBe(0);
  });

  it('keeps the mail address changed just before the freeze', async () => {
    const editing = await openTransaction((tx) =>
      tx.account.update({
        where: { id: alice.id },
        data: { mail: 'new@example.com' },
      }),
    );
    const response = freeze('alice');
    await untilWaiting(1);
    await editing.commit();

    expect((await response).status).toBe(204);
    const frozen = await prismaClient.frozenAccount.findUnique({
      where: { id: alice.id },
    });
    expect(frozen?.mail).toBe('new@example.com');
  });
});

describe('a login during a freeze', () => {
  it('leaves tokens that can neither be refreshed nor used to post', async () => {
    const freezing = await freezeHalfway();
    const res = await login(alice.email);
    expect(res.status).toBe(200);
    const tokens = (await res.json()) as Record<string, string>;
    await freezing.finish();

    const refreshed = await request('POST', '/v0/refresh', {
      body: { refresh_token: tokens.refresh_token },
    });
    expect(await summarize(refreshed)).toStrictEqual(
      errorOf(403, 'YOU_ARE_FROZEN'),
    );
    const posted = await request('POST', '/v0/notes', {
      token: tokens.authorization_token,
      body: { content: 'hi', visibility: 'PUBLIC', attachment_file_ids: [] },
    });
    expect(posted.ok).toBe(false);
    await expectNothingLeftOfAlice();
  });
});

describe('two freezes at the same time', () => {
  it('freezes the account once', async () => {
    const other = await createPrivilegedAccount('other');
    const blocker = await openTransaction(
      (tx) => tx.$queryRaw`SELECT id FROM note WHERE id = '2' FOR UPDATE`,
    );
    const responses = [freeze('alice'), freeze('alice', other)];
    await untilWaiting(2);
    await blocker.commit();

    const results = await Promise.all(
      responses.map(async (res) => summarize(await res)),
    );
    expect(results.toSorted((a, b) => a.status - b.status)).toStrictEqual([
      { status: 204, body: '' },
      errorOf(400, 'ALREADY_FROZEN'),
    ]);
    await expectNothingLeftOfAlice();
  });

  // Those of accounts related to each other would deadlock otherwise.
  it('are processed one after the other', async () => {
    const other = await createAccount('other');
    const freezing = await freezeHalfway();
    const response = freeze('other');
    await untilWaiting(2);
    const during = await request('GET', `/v0/accounts/${other.id}`);
    await freezing.finish();

    expect(during.status).toBe(200);
    expect((await response).status).toBe(204);
  });

  it('freezes both accounts related to each other', async () => {
    await prismaClient.following.createMany({
      data: [
        { fromId: alice.id, toId: bob.id },
        { fromId: bob.id, toId: alice.id },
      ],
    });

    const responses = await Promise.all([freeze('alice'), freeze('bob')]);

    expect(responses.map((res) => res.status)).toStrictEqual([204, 204]);
    await expectNothingLeftOfAlice();
  });
});
