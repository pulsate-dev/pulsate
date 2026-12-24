import { Result } from '@mikuroxina/mini-fn';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prismaClient } from '../../../pkg/adaptors/prisma.ts';
import { valkeyClient } from '../../../pkg/adaptors/valkey.ts';
import {
  type EventSubscription,
  eventSubscriber,
} from '../../../pkg/internal/event/mod.ts';
import { startTimelineEventSubscriptions } from '../../../pkg/timeline/mod.ts';
import {
  createAccount,
  createMedium,
  createPrivilegedAccount,
  errorOf,
  request,
  summarize,
} from './helpers.ts';

type Account = Awaited<ReturnType<typeof createAccount>>;

let admin: Account;
let alice: Account;
let bob: Account;
let aliceMedium: string;
let bobMedium: string;

beforeEach(async () => {
  [admin, alice, bob] = await Promise.all([
    createPrivilegedAccount('admin'),
    createAccount('alice'),
    createAccount('bob'),
  ]);
  aliceMedium = (await createMedium(alice.id)).id;
  bobMedium = (await createMedium(bob.id)).id;
  await addNote('original', alice, { text: 'original' });
});

const freeze = async (name: string) =>
  request('PUT', `/v0/accounts/${name}/freeze`, { token: admin.token });

const addNote = async (
  id: string,
  author: Account,
  {
    text = '',
    cw = '',
    renoteId,
    media = [],
  }: {
    text?: string;
    cw?: string;
    renoteId?: string;
    media?: readonly string[];
  },
) => {
  await prismaClient.note.create({
    data: {
      id,
      text,
      contentsWarningComment: cw,
      authorId: author.id,
      renoteId,
      noteAttachment: {
        create: media.map((mediumId) => ({ mediumId, alt: '' })),
      },
    },
  });
};

describe('posts of other accounts after a freeze', () => {
  const survivorOf = async (id: string) =>
    prismaClient.note.findUnique({
      where: { id },
      select: {
        text: true,
        contentsWarningComment: true,
        renoteId: true,
        noteAttachment: { select: { mediumId: true } },
      },
    });

  it.each([
    ['a renote', () => ({})],
    [
      'a quote with only media of the account',
      () => ({ media: [aliceMedium] }),
    ],
  ])('deletes %s', async (_, content) => {
    await addNote('post', bob, { renoteId: 'original', ...content() });

    expect((await freeze('alice')).status).toBe(204);

    expect(await survivorOf('post')).toBeNull();
  });

  it.each([
    ['a text', () => ({ text: 'hi' })],
    ['a contents warning', () => ({ cw: 'warning' })],
    ['media of another account', () => ({ media: [bobMedium] })],
    ['media of both accounts', () => ({ media: [aliceMedium, bobMedium] })],
  ])('keeps a quote with %s', async (_, content) => {
    const {
      text = '',
      cw = '',
      media = [],
    } = content() as {
      text?: string;
      cw?: string;
      media?: string[];
    };
    await addNote('post', bob, { text, cw, media, renoteId: 'original' });

    expect((await freeze('alice')).status).toBe(204);

    expect(await survivorOf('post')).toStrictEqual({
      text,
      contentsWarningComment: cw,
      renoteId: null,
      noteAttachment: media
        .filter((mediumId) => mediumId !== aliceMedium)
        .map((mediumId) => ({ mediumId })),
    });
  });

  it('deletes a note with only media of the account and its renote', async () => {
    await addNote('post', bob, { media: [aliceMedium] });
    await addNote('renote', admin, { renoteId: 'post' });

    expect((await freeze('alice')).status).toBe(204);

    expect(await survivorOf('post')).toBeNull();
    expect(await survivorOf('renote')).toBeNull();
  });

  it('keeps the renote of a note that is not deleted', async () => {
    await addNote('note', bob, { text: 'hi' });
    await addNote('renote', admin, { renoteId: 'note' });
    await addNote('quote', admin, { renoteId: 'note', media: [aliceMedium] });

    expect((await freeze('alice')).status).toBe(204);

    const renote = {
      text: '',
      contentsWarningComment: '',
      renoteId: 'note',
      noteAttachment: [],
    };
    expect(await survivorOf('renote')).toStrictEqual(renote);
    expect(await survivorOf('quote')).toStrictEqual(renote);
  });

  it('deletes only the direct notes that are left with nothing', async () => {
    const send = (id: string, text: string, media: string[]) =>
      prismaClient.directNote.create({
        data: {
          id,
          text,
          authorId: bob.id,
          recipientId: admin.id,
          directNoteAttachment: {
            create: media.map((mediumId) => ({ mediumId, alt: '' })),
          },
        },
      });
    await send('emptied', '', [aliceMedium]);
    await send('own medium', '', [aliceMedium, bobMedium]);
    await send('text', 'hi', [aliceMedium]);

    expect((await freeze('alice')).status).toBe(204);

    const left = await prismaClient.directNote.findMany();
    expect(left.map(({ id }) => id).toSorted()).toStrictEqual([
      'own medium',
      'text',
    ]);
  });
});

describe('a freeze that fails halfway', () => {
  it('leaves the data of the account and of others as it was', async () => {
    await addNote('renote', bob, { renoteId: 'original' });
    // Makes the last statement of the transaction fail.
    await prismaClient.frozenAccount.create({
      data: {
        id: 'other',
        name: 'other',
        mail: alice.email,
        frozenAt: new Date(),
      },
    });

    expect((await freeze('alice')).status).toBe(500);

    expect((await request('GET', `/v0/accounts/${alice.id}`)).status).toBe(200);
    const notes = await prismaClient.note.findMany({ orderBy: { id: 'asc' } });
    expect(notes.map(({ id }) => id)).toStrictEqual(['original', 'renote']);

    // It can be retried once the cause is gone.
    await prismaClient.frozenAccount.delete({ where: { id: 'other' } });
    expect((await freeze('alice')).status).toBe(204);
  });
});

describe('the home timeline of a frozen account', () => {
  let subscription: EventSubscription;
  beforeAll(async () => {
    subscription = Result.unwrap(
      await startTimelineEventSubscriptions(eventSubscriber),
    );
  });
  afterAll(async () => {
    await subscription.stop();
  });

  it('is deleted, and those of others are kept', async () => {
    const keyOf = (account: Account) => `timeline:home:${account.id}`;
    await valkeyClient.zadd(keyOf(alice), 1, 'original');
    await valkeyClient.zadd(keyOf(bob), 1, 'original');

    expect((await freeze('alice')).status).toBe(204);

    expect(await valkeyClient.exists(keyOf(alice))).toBe(0);
    expect(await valkeyClient.exists(keyOf(bob))).toBe(1);
  });
});

describe('freezing an account frozen by the old version', () => {
  it('moves it', async () => {
    await prismaClient.account.update({
      where: { id: alice.id },
      data: { frozen: 1 },
    });

    expect((await freeze('alice')).status).toBe(204);

    expect(await summarize(await freeze('alice'))).toStrictEqual(
      errorOf(400, 'ALREADY_FROZEN'),
    );
  });
});
