import { beforeEach, describe, expect, it } from 'vitest';
import { prismaClient } from '../../../pkg/adaptors/prisma.ts';

const accounts = ['alice', 'bob', 'carol'] as const;
type Name = (typeof accounts)[number];

const now = new Date('2026-01-01T00:00:00.000Z');
const pairs = accounts.flatMap((from) =>
  accounts.filter((to) => to !== from).map((to) => ({ from, to })),
);

// Every account owns one of everything and relates to everything of the others, so each foreign key is exercised in both directions.
beforeEach(async () => {
  await prismaClient.account.createMany({
    data: accounts.map((id) => ({
      id,
      name: id,
      nickname: id,
      mail: `${id}@example.com`,
    })),
  });
  await prismaClient.medium.createMany({
    data: accounts.map((id) => ({
      id: `medium-${id}`,
      name: 'image.png',
      mime: 'image/png',
      hash: 'hash',
      nsfw: false,
      authorId: id,
      thumbnailUrl: '',
      url: '',
    })),
  });
  await prismaClient.accountAvatar.createMany({
    data: accounts.map((id) => ({ accountId: id, mediumId: `medium-${id}` })),
  });
  await prismaClient.accountHeader.createMany({
    data: accounts.map((id) => ({ accountId: id, mediumId: `medium-${id}` })),
  });
  await prismaClient.note.createMany({
    data: accounts.map((id) => ({ id: `note-${id}`, text: id, authorId: id })),
  });
  await prismaClient.noteAttachment.createMany({
    data: accounts.map((id) => ({
      mediumId: `medium-${id}`,
      noteId: `note-${id}`,
      alt: '',
    })),
  });
  await prismaClient.list.createMany({
    data: accounts.map((id) => ({
      id: `list-${id}`,
      title: id,
      accountId: id,
    })),
  });

  const between = ({ from, to }: { from: Name; to: Name }) => `${from}-${to}`;
  await prismaClient.following.createMany({
    data: pairs.map(({ from, to }) => ({ fromId: from, toId: to })),
  });
  await prismaClient.listMember.createMany({
    data: pairs.map(({ from, to }) => ({
      listId: `list-${from}`,
      memberId: to,
    })),
  });
  await prismaClient.reaction.createMany({
    data: pairs.map((p) => ({
      reactionId: between(p),
      reactedById: p.from,
      reactedToId: `note-${p.to}`,
      body: '👍',
    })),
  });
  await prismaClient.bookmark.createMany({
    data: pairs.map(({ from, to }) => ({
      accountId: from,
      noteId: `note-${to}`,
    })),
  });
  await prismaClient.directNote.createMany({
    data: pairs.map((p) => ({
      id: between(p),
      text: 'hello',
      authorId: p.from,
      recipientId: p.to,
    })),
  });
  await prismaClient.directNoteAttachment.createMany({
    data: pairs.map((p) => ({
      mediumId: `medium-${p.from}`,
      directNoteId: between(p),
      alt: '',
    })),
  });
  await prismaClient.directNoteReaction.createMany({
    data: pairs.map((p) => ({
      reactionId: between(p),
      reactedById: p.to,
      reactedToId: between(p),
      body: '👍',
    })),
  });
  await prismaClient.notification.createMany({
    data: pairs.map((p) => ({
      id: between(p),
      recipientID: p.to,
      notificationType: 0,
      actorType: 'account',
      actorID: p.from,
      createdAt: now,
      sourceID: '',
      activityID: '',
    })),
  });
});

const deleteAlice = () =>
  prismaClient.account.delete({ where: { id: 'alice' } });

const keysOf = async <T>(rows: Promise<T[]>, key: (row: T) => string) =>
  (await rows).map(key).toSorted();

describe('deleting an account row', () => {
  it('deletes what the account owns and what others relate to it, and nothing else', async () => {
    await deleteAlice();

    const owned = ['bob', 'carol'];
    const related = ['bob-carol', 'carol-bob'];
    expect({
      medium: await keysOf(prismaClient.medium.findMany(), (r) => r.authorId),
      avatar: await keysOf(
        prismaClient.accountAvatar.findMany(),
        (r) => r.accountId,
      ),
      header: await keysOf(
        prismaClient.accountHeader.findMany(),
        (r) => r.accountId,
      ),
      note: await keysOf(prismaClient.note.findMany(), (r) => r.authorId),
      noteAttachment: await keysOf(
        prismaClient.noteAttachment.findMany(),
        (r) => r.noteId,
      ),
      list: await keysOf(prismaClient.list.findMany(), (r) => r.accountId),
      following: await keysOf(
        prismaClient.following.findMany(),
        (r) => `${r.fromId}-${r.toId}`,
      ),
      listMember: await keysOf(
        prismaClient.listMember.findMany(),
        (r) => `${r.listId}-${r.memberId}`,
      ),
      reaction: await keysOf(
        prismaClient.reaction.findMany(),
        (r) => r.reactionId,
      ),
      bookmark: await keysOf(
        prismaClient.bookmark.findMany(),
        (r) => `${r.accountId}-${r.noteId}`,
      ),
      directNote: await keysOf(prismaClient.directNote.findMany(), (r) => r.id),
      directNoteAttachment: await keysOf(
        prismaClient.directNoteAttachment.findMany(),
        (r) => r.directNoteId,
      ),
      directNoteReaction: await keysOf(
        prismaClient.directNoteReaction.findMany(),
        (r) => r.reactionId,
      ),
      notification: await keysOf(
        prismaClient.notification.findMany(),
        (r) => r.id,
      ),
    }).toStrictEqual({
      medium: owned,
      avatar: owned,
      header: owned,
      note: owned,
      noteAttachment: ['note-bob', 'note-carol'],
      list: owned,
      following: related,
      listMember: ['list-bob-carol', 'list-carol-bob'],
      reaction: related,
      bookmark: ['bob-note-carol', 'carol-note-bob'],
      directNote: related,
      directNoteAttachment: related,
      directNoteReaction: related,
      notification: related,
    });
  });

  it('keeps a renote by another account and clears its reference', async () => {
    await prismaClient.note.create({
      data: {
        id: 'quote',
        text: 'quote',
        authorId: 'bob',
        renoteId: 'note-alice',
      },
    });

    await deleteAlice();

    expect(
      await prismaClient.note.findUnique({ where: { id: 'quote' } }),
    ).toMatchObject({ text: 'quote', renoteId: null });
  });
});
