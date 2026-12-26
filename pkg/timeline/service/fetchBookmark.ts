import { Ether, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { Note, NoteID } from '../../notes/model/note.ts';
import {
  type BookmarkTimelineFilter,
  type BookmarkTimelineRepository,
  bookmarkTimelineRepoSymbol,
  type TimelineRepository,
  timelineRepoSymbol,
} from '../model/repository.ts';
import { TimelineAction, TimelinePolicy } from '../policy/timelinePolicy.ts';
import {
  type NoteVisibilityService,
  noteVisibilitySymbol,
} from './noteVisibility.ts';

export class FetchBookmarkService {
  readonly #bookmarkRepository: BookmarkTimelineRepository;
  readonly #timelineRepository: TimelineRepository;
  readonly #noteVisibility: NoteVisibilityService;
  constructor(
    bookmarkRepository: BookmarkTimelineRepository,
    timelineRepository: TimelineRepository,
    noteVisibility: NoteVisibilityService,
  ) {
    this.#bookmarkRepository = bookmarkRepository;
    this.#timelineRepository = timelineRepository;
    this.#noteVisibility = noteVisibility;
  }

  /**
   * Clients page by the ID of a returned note, so an empty page would hide every
   * bookmark behind it. Pages without readable notes are skipped for that reason.
   */
  async fetchReadableBookmarkNotes(
    principal: Principal<AccountID>,
    accountID: AccountID,
    filter: BookmarkTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    let cursor = filter;
    while (true) {
      const noteIDsRes = await this.fetchBookmarkByAccountID(
        principal,
        accountID,
        cursor,
      );
      if (Result.isErr(noteIDsRes)) {
        return noteIDsRes;
      }
      const noteIDs = Result.unwrap(noteIDsRes);
      const nextID = filter.afterId ? noteIDs.at(0) : noteIDs.at(-1);
      if (nextID === undefined) {
        return Result.ok([]);
      }

      const notes = await this.fetchBookmarkNotes(principal, noteIDs);
      if (Result.isErr(notes) || Result.unwrap(notes).length > 0) {
        return notes;
      }
      cursor = filter.afterId
        ? { ...filter, afterId: nextID }
        : { ...filter, beforeId: nextID };
    }
  }

  async fetchBookmarkByAccountID(
    principal: Principal<AccountID>,
    accountID: AccountID,
    filter: BookmarkTimelineFilter,
  ): Promise<Result.Result<Error, NoteID[]>> {
    const authorized = TimelinePolicy.authorize(
      principal,
      TimelineAction.readBookmark,
      accountID,
      {},
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    return await this.#bookmarkRepository.findByAccountID(accountID, filter);
  }

  async fetchBookmarkNotes(
    principal: Principal<AccountID>,
    noteIDs: readonly NoteID[],
  ): Promise<Result.Result<Error, Note[]>> {
    // NOTE: This function is simply used to fetch multiple posts by retrieving Notes from the IDs obtained in fetchBookmarkByAccountID.
    const res = await this.#timelineRepository
      .getHomeTimeline(noteIDs, {
        hasAttachment: false,
        noNsfw: false,
      })
      .then(
        Result.map((notes) => {
          const notesByID = new Map(notes.map((note) => [note.getID(), note]));
          return noteIDs.flatMap((id) => {
            const note = notesByID.get(id);
            return note ? [note] : [];
          });
        }),
      );
    if (Result.isErr(res)) {
      return res;
    }

    // The account may no longer be allowed to read a note it has bookmarked.
    return await this.#noteVisibility.excludeFrozenAuthors(
      await this.#noteVisibility.handle({
        principal,
        notes: Result.unwrap(res),
      }),
    );
  }
}
export const fetchBookmarkServiceSymbol =
  Ether.newEtherSymbol<FetchBookmarkService>();
export const fetchBookmark = Ether.newEther(
  fetchBookmarkServiceSymbol,
  ({ bookmarkRepository, timelineRepository, noteVisibility }) =>
    new FetchBookmarkService(
      bookmarkRepository,
      timelineRepository,
      noteVisibility,
    ),
  {
    bookmarkRepository: bookmarkTimelineRepoSymbol,
    timelineRepository: timelineRepoSymbol,
    noteVisibility: noteVisibilitySymbol,
  },
);
