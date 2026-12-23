import { Option, Result } from '@mikuroxina/mini-fn';

import {
  beforeEach,
  describe,
  expect,
  it,
  type MockedObject,
  vi,
} from 'vitest';
import type { Account } from '../../accounts/model/account.ts';
import { generateDummyAccount } from '../../accounts/testData/testData.ts';
import type { AccountModuleFacade } from '../../intermodule/account.ts';
import type { EventPublisher } from '../../internal/event/mod.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import {
  InMemoryBookmarkRepository,
  InMemoryNoteAttachmentRepository,
  InMemoryNoteRepository,
  InMemoryReactionRepository,
} from '../adaptor/repository/dummy.ts';
import { NoteNotFoundError } from '../model/errors.ts';
import type { Note } from '../model/note.ts';
import { generateDummyNote } from '../testData/testData.ts';
import { CreateBookmarkService } from './createBookmark.ts';
import { FetchService } from './fetch.ts';

const author = generateDummyAccount();
const note = generateDummyNote({
  authorID: author.getID(),
  content: 'Hello world',
});
const anotherNote = generateDummyNote({
  authorID: author.getID(),
  content: 'Another note',
});
const noteID = note.getID();
const anotherNoteID = anotherNote.getID();
const accountID = generateDummyID<Account>();
const anotherAccountID = generateDummyID<Account>();

const noteRepository = new InMemoryNoteRepository([note, anotherNote]);
const bookmarkRepository = new InMemoryBookmarkRepository();
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;
const createBookmarkService = new CreateBookmarkService(
  bookmarkRepository,
  noteRepository,
  eventPublisher,
  new FetchService(
    noteRepository,
    {
      fetchAccount: async () => Result.ok(author),
      isFollowing: async () => Result.ok(false),
    } as unknown as AccountModuleFacade,
    new InMemoryNoteAttachmentRepository([], []),
    new InMemoryReactionRepository(),
  ),
);

describe('CreateBookmarkService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bookmarkRepository.reset();
  });

  it('success to create bookmark', async () => {
    const res = await createBookmarkService.handle(noteID, accountID);

    expect(Result.isOk(res)).toBe(true);
    expect(
      Option.isSome(await bookmarkRepository.findByID({ noteID, accountID })),
    ).toBe(true);
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'note.bookmark.created' }),
    ]);
  });

  it('fail to re-create bookmark from same account', async () => {
    await createBookmarkService.handle(noteID, accountID);
    const res = await createBookmarkService.handle(noteID, accountID);

    expect(Result.isErr(res)).toBe(true);
    expect(
      Option.isSome(await bookmarkRepository.findByID({ noteID, accountID })),
    ).toBe(true);
  });

  it('fail when the note is not readable', async () => {
    const hidden = generateDummyNote({
      authorID: author.getID(),
      visibility: 'FOLLOWERS',
    });
    await noteRepository.create(hidden);

    const res = await createBookmarkService.handle(hidden.getID(), accountID);

    expect(Result.unwrapErr(res)).toBeInstanceOf(NoteNotFoundError);
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
  });

  it('fail when note not found', async () => {
    const res = await createBookmarkService.handle(
      generateDummyID<Note>(),
      accountID,
    );
    expect(Result.isErr(res)).toBe(true);
  });

  it('success to create bookmark for another note', async () => {
    const res = await createBookmarkService.handle(anotherNoteID, accountID);

    expect(Result.isOk(res)).toBe(true);
    expect(
      Option.isSome(
        await bookmarkRepository.findByID({ noteID: anotherNoteID, accountID }),
      ),
    ).toBe(true);
  });

  it('success to create bookmark from another account', async () => {
    const res = await createBookmarkService.handle(noteID, anotherAccountID);

    expect(Result.isOk(res)).toBe(true);
    expect(
      Option.isSome(
        await bookmarkRepository.findByID({
          noteID,
          accountID: anotherAccountID,
        }),
      ),
    ).toBe(true);
  });
});
