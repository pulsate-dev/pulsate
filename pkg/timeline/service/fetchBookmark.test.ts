import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it, vi } from 'vitest';
import type { AccountID } from '../../accounts/model/account.ts';
import { generateDummyAccount } from '../../accounts/testData/testData.ts';
import type { AccountModuleFacade } from '../../intermodule/account.ts';
import { DUMMY_BASE_DATE } from '../../internal/id/dummy.ts';
import { addDuration } from '../../internal/time/mod.ts';
import { Bookmark } from '../../notes/model/bookmark.ts';
import { generateDummyNote } from '../../notes/testData/testData.ts';
import {
  InMemoryBookmarkTimelineRepository,
  InMemoryTimelineRepository,
} from '../adaptor/repository/dummy.ts';
import { TimelineInsufficientPermissionError } from '../model/errors.ts';
import { FetchBookmarkService } from './fetchBookmark.ts';
import { NoteVisibilityService } from './noteVisibility.ts';

const accountA = generateDummyAccount().getID();
const principalA = { kind: 'account', accountId: accountA } as const;
const accountB = generateDummyAccount().getID();
const frozenAuthor = generateDummyAccount().getID();
const bookmarkedNote = (seconds: number) =>
  generateDummyNote({
    createdAt: addDuration(DUMMY_BASE_DATE, { seconds }),
  }).getID();
const bookmarks = [
  Bookmark.reconstruct({ accountID: accountA, noteID: bookmarkedNote(0) }),
  Bookmark.reconstruct({ accountID: accountA, noteID: bookmarkedNote(1) }),
  Bookmark.reconstruct({ accountID: accountB, noteID: bookmarkedNote(2) }),
  Bookmark.reconstruct({ accountID: accountB, noteID: bookmarkedNote(3) }),
  Bookmark.reconstruct({ accountID: accountB, noteID: bookmarkedNote(4) }),
];

describe('FetchBookmarkService', () => {
  const repo = new InMemoryBookmarkTimelineRepository(bookmarks);
  const timelineRepo = new InMemoryTimelineRepository();
  const visibility = new NoteVisibilityService({
    fetchFollowers: async () => Result.ok([]),
    fetchAccounts: async (ids: readonly AccountID[]) =>
      Result.ok(
        ids.map((id) =>
          generateDummyAccount({
            id,
            frozen: id === frozenAuthor ? 'frozen' : 'normal',
          }),
        ),
      ),
  } as unknown as AccountModuleFacade);
  const service = new FetchBookmarkService(repo, timelineRepo, visibility);

  it('should not return bookmarked notes that are no longer visible', async () => {
    const visible = generateDummyNote({ visibility: 'PUBLIC' });
    const hidden = generateDummyNote({ visibility: 'FOLLOWERS' });
    const serviceWithNotes = new FetchBookmarkService(
      repo,
      new InMemoryTimelineRepository([visible, hidden]),
      visibility,
    );

    const res = await serviceWithNotes.fetchBookmarkNotes(principalA, [
      visible.getID(),
      hidden.getID(),
    ]);

    expect(Result.unwrap(res)).toStrictEqual([visible]);
  });

  it('should not return bookmarked notes of frozen authors', async () => {
    const note = generateDummyNote({
      authorID: frozenAuthor,
      visibility: 'PUBLIC',
    });
    const serviceWithNotes = new FetchBookmarkService(
      repo,
      new InMemoryTimelineRepository([note]),
      visibility,
    );

    const res = await serviceWithNotes.fetchBookmarkNotes(principalA, [
      note.getID(),
    ]);

    expect(Result.unwrap(res)).toStrictEqual([]);
  });

  it.each([
    ['beforeId', 1],
    ['afterId', 0],
  ] as const)(
    'skips a page without readable notes by %s',
    async (key, edge) => {
      const visible = generateDummyNote({ visibility: 'PUBLIC' });
      const hiddenNotes = [10, 9].map((seconds) =>
        generateDummyNote({
          createdAt: addDuration(DUMMY_BASE_DATE, { seconds }),
          visibility: 'FOLLOWERS',
        }),
      );
      const hidden = hiddenNotes.map((note) => note.getID());
      const pagedRepo = new InMemoryBookmarkTimelineRepository();
      const find = vi
        .spyOn(pagedRepo, 'findByAccountID')
        .mockResolvedValueOnce(Result.ok(hidden))
        .mockResolvedValueOnce(Result.ok([visible.getID()]));
      const serviceWithNotes = new FetchBookmarkService(
        pagedRepo,
        new InMemoryTimelineRepository([visible, ...hiddenNotes]),
        visibility,
      );
      const filter = { hasAttachment: false, noNsfw: false };

      const res = await serviceWithNotes.fetchReadableBookmarkNotes(
        principalA,
        accountA,
        {
          ...filter,
          [key]: bookmarkedNote(5),
        },
      );

      expect(Result.unwrap(res)).toStrictEqual([visible]);
      expect(find).toHaveBeenLastCalledWith(accountA, {
        ...filter,
        [key]: hidden[edge],
      });
    },
  );

  it('returns no notes when no bookmark is readable', async () => {
    const hidden = generateDummyNote({ visibility: 'FOLLOWERS' });
    const serviceWithNotes = new FetchBookmarkService(
      new InMemoryBookmarkTimelineRepository([
        Bookmark.reconstruct({ accountID: accountA, noteID: hidden.getID() }),
      ]),
      new InMemoryTimelineRepository([hidden]),
      visibility,
    );

    const res = await serviceWithNotes.fetchReadableBookmarkNotes(
      principalA,
      accountA,
      {
        hasAttachment: false,
        noNsfw: false,
      },
    );

    expect(Result.unwrap(res)).toStrictEqual([]);
  });

  it('should fetch bookmarks by accountID', async () => {
    const res = await service.fetchBookmarkByAccountID(
      { kind: 'account', accountId: accountA },
      accountA,
      {
        hasAttachment: false,
        noNsfw: false,
      },
    );

    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res)).toStrictEqual([
      bookmarks[1]?.getNoteID(),
      bookmarks[0]?.getNoteID(),
    ]);
    expect(res).toHaveLength(2);
  });

  it('should return when set beforeID', async () => {
    const res = await service.fetchBookmarkByAccountID(
      { kind: 'account', accountId: accountB },
      accountB,
      {
        hasAttachment: false,
        noNsfw: false,
        beforeId: bookmarks[4]?.getNoteID(),
      },
    );

    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res)).toStrictEqual([
      bookmarks[3]?.getNoteID(),
      bookmarks[2]?.getNoteID(),
    ]);
    expect(res).toHaveLength(2);
  });

  it('should reject reading bookmarks of another account', async () => {
    const res = await service.fetchBookmarkByAccountID(
      { kind: 'account', accountId: accountB },
      accountA,
      { hasAttachment: false, noNsfw: false },
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      TimelineInsufficientPermissionError,
    );
  });
});
