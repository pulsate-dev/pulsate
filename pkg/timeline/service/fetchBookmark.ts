import { Ether, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import type { Note, NoteID } from '../../notes/model/note.ts';
import {
  type BookmarkTimelineFilter,
  type BookmarkTimelineRepository,
  bookmarkTimelineRepoSymbol,
  type TimelineRepository,
  timelineRepoSymbol,
} from '../model/repository.ts';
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

  async fetchBookmarkByAccountID(
    accountID: AccountID,
    filter: BookmarkTimelineFilter,
  ): Promise<Result.Result<Error, NoteID[]>> {
    return await this.#bookmarkRepository.findByAccountID(accountID, filter);
  }

  async fetchBookmarkNotes(
    accountID: AccountID,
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

    // The visibility may no longer allow the account to read a note it has bookmarked.
    return Result.ok(
      await this.#noteVisibility.handle({
        accountID,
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
