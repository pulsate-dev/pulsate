import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../../accounts/model/account.ts';
import { AccountNotFoundError } from '../../../accounts/model/errors.ts';
import type { NoteModuleFacade } from '../../../intermodule/note.ts';
import type { Bookmark } from '../../../notes/model/bookmark.ts';
import type { DirectNote } from '../../../notes/model/directNote.ts';
import type {
  Note,
  NoteID,
  NoteVisibility,
} from '../../../notes/model/note.ts';
import {
  ListInternalError,
  ListNotFoundError,
  TimelineCursorsConflictingError,
} from '../../model/errors.ts';
import { List, type ListID } from '../../model/list.ts';
import {
  type BookmarkTimelineFilter,
  type BookmarkTimelineRepository,
  type ConversationNotesFilter,
  type ConversationRecipient,
  type ConversationRepository,
  type FetchAccountTimelineFilter,
  type FetchHomeTimelineFilter,
  type FetchLatestNotesFilter,
  type FetchListTimelineFilter,
  type ListRepository,
  listRepoSymbol,
  type TimelineRepository,
} from '../../model/repository.ts';

export class InMemoryTimelineRepository implements TimelineRepository {
  #data: Map<NoteID, Note>;

  constructor(data: readonly Note[] = [], noteModuleFacade?: NoteModuleFacade) {
    this.#data = new Map(data.map((v) => [v.getID(), v]));

    if (!noteModuleFacade) {
      return;
    }
    noteModuleFacade.subscribeNoteCreation(async (note: Note) => {
      this.#data.set(note.getID(), note);
    });
  }

  async getAccountTimeline(
    accountId: AccountID,
    filter: FetchAccountTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    if (filter.afterId && filter.beforeId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const accountNotes = [...this.#data].filter(
      ([_, note]) => note.getAuthorID() === accountId,
    );

    // NOTE: filter out DIRECT notes
    const filtered = accountNotes
      .filter(([_, note]) => note.getVisibility() !== 'DIRECT')
      .map((v) => v[1]);

    // ToDo: filter hasAttachment, noNSFW
    filtered.sort(
      (a, b) => b.getCreatedAt().getTime() - a.getCreatedAt().getTime(),
    );

    if (filter.afterId) {
      const afterIndex = filtered
        .reverse()
        .findIndex((note) => note.getID() === filter.afterId);

      return Result.ok(filtered.slice(afterIndex).reverse());
    }

    if (filter.beforeId) {
      const beforeIndex = filter.beforeId
        ? filtered.findIndex((note) => note.getID() === filter.beforeId)
        : filtered.length;

      return Result.ok(filtered.slice(beforeIndex + 1));
    }

    // ToDo: replace 20 with constant
    // NOTE: 20 is the default number of notes to be returned
    return Result.ok(filtered.slice(0, 20));
  }

  async getHomeTimeline(
    noteIDs: readonly NoteID[],
    filter: FetchHomeTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    if (filter.beforeId && filter.afterId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const notes: Note[] = [];
    for (const noteID of noteIDs) {
      const n = this.#data.get(noteID);
      if (!n) {
        // ToDo: return NoteNotFoundError
        return Result.err(new Error('Not found'));
      }
      notes.push(n);
    }

    // NOTE: filter DIRECT notes
    const filtered = notes.filter((note) => note.getVisibility() !== 'DIRECT');
    // ToDo: filter hasAttachment, noNSFW

    // Sort by createdAt descending
    filtered.sort(
      (a, b) => b.getCreatedAt().getTime() - a.getCreatedAt().getTime(),
    );

    // Cursor pagination
    if (filter.afterId) {
      const afterIndex = filtered.findIndex(
        (note) => note.getID() === filter.afterId,
      );
      if (afterIndex === -1) {
        return Result.ok([]);
      }
      return Result.ok(filtered.slice(0, afterIndex));
    }

    if (filter.beforeId) {
      const beforeIndex = filtered.findIndex(
        (note) => note.getID() === filter.beforeId,
      );
      if (beforeIndex === -1) {
        return Result.ok([]);
      }
      return Result.ok(filtered.slice(beforeIndex + 1));
    }

    return Result.ok(filtered);
  }

  async getPublicTimeline(
    filter: FetchHomeTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    if (filter.afterId && filter.beforeId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const publicNotes = [...this.#data.values()]
      .filter((note) => note.getVisibility() === 'PUBLIC')
      .sort((a, b) => b.getCreatedAt().getTime() - a.getCreatedAt().getTime());

    // ToDo: filter hasAttachment, noNSFW

    if (filter.afterId) {
      const afterIndex = publicNotes.findIndex(
        (note) => note.getID() === filter.afterId,
      );

      if (afterIndex === -1) {
        return Result.ok(publicNotes.slice(0, 20));
      }
      const startIndex = Math.max(0, afterIndex - 20);
      return Result.ok(publicNotes.slice(startIndex, afterIndex));
    }

    if (filter.beforeId) {
      const beforeIndex = publicNotes.findLastIndex(
        (note) => note.getID() === filter.beforeId,
      );

      return Result.ok(publicNotes.slice(beforeIndex + 1, beforeIndex + 21));
    }

    return Result.ok(publicNotes.slice(0, 20));
  }

  async fetchListTimeline(
    noteId: readonly NoteID[],
    filter: FetchListTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    if (filter.beforeId && filter.afterId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }
    const notes: Note[] = [];
    for (const noteID of noteId) {
      const n = this.#data.get(noteID);
      if (!n) {
        // ToDo: return NoteNotFoundError
        return Result.err(new Error('Not found'));
      }
      notes.push(n);
    }

    // NOTE: filter out DIRECT notes
    // ToDo: Consider whether to filter out when Visibility is ‘FOLLOWERS’.
    const directFiltered = notes.filter(
      (note) => note.getVisibility() !== 'DIRECT',
    );

    // Apply filters
    const hasAttachmentFiltered = filter.hasAttachment
      ? directFiltered // Note: This dummy implementation doesn't have attachment data, so we'll just keep all notes
      : directFiltered;

    const nsfwFiltered = filter.noNsfw
      ? hasAttachmentFiltered // Note: This dummy implementation doesn't filter NSFW notes
      : hasAttachmentFiltered;

    return Result.ok(
      nsfwFiltered.sort(
        (a, b) => b.getCreatedAt().getTime() - a.getCreatedAt().getTime(),
      ),
    );
  }

  async fetchLatestNotes({
    authorIDs,
    includeFollowersNotes,
    limit,
  }: FetchLatestNotesFilter): Promise<Result.Result<Error, Note[]>> {
    const allowed: readonly NoteVisibility[] = includeFollowersNotes
      ? ['PUBLIC', 'HOME', 'FOLLOWERS']
      : ['PUBLIC', 'HOME'];
    return Result.ok(
      [...this.#data.values()]
        .filter(
          (note) =>
            authorIDs.includes(note.getAuthorID()) &&
            allowed.includes(note.getVisibility()) &&
            Option.isNone(note.getDeletedAt()),
        )
        .sort((a, b) => b.getCreatedAt().getTime() - a.getCreatedAt().getTime())
        .slice(0, limit),
    );
  }

  reset(data: readonly Note[] = []) {
    this.#data.clear();
    this.#data = new Map(data.map((v) => [v.getID(), v]));
  }
}

export class InMemoryListRepository implements ListRepository {
  #listData: Map<ListID, List>;
  #notes: Map<NoteID, Note>;

  constructor(data: readonly List[] = [], notes: readonly Note[] = []) {
    this.#listData = new Map(data.map((v) => [v.getId(), v]));
    this.#notes = new Map(notes.map((v) => [v.getID(), v]));
  }

  async create(list: List): Promise<Result.Result<Error, void>> {
    if (this.#listData.has(list.getId())) {
      return Result.err(
        new ListInternalError('List already exists', { cause: null }),
      );
    }
    this.#listData.set(list.getId(), list);
    return Result.ok(undefined);
  }

  async edit(list: List): Promise<Result.Result<Error, void>> {
    this.#listData.set(list.getId(), list);
    return Result.ok(undefined);
  }

  async deleteById(listId: ListID): Promise<Result.Result<Error, void>> {
    if (!this.#listData.delete(listId)) {
      return Result.err(
        new ListNotFoundError('List not found', { cause: null }),
      );
    }
    return Result.ok(undefined);
  }

  async fetchList(listId: ListID): Promise<Result.Result<Error, List>> {
    const list = this.#listData.get(listId);
    if (!list) {
      return Result.err(new ListNotFoundError('Not found', { cause: null }));
    }
    return Result.ok(list);
  }

  async fetchListsByMemberAccountID(
    accountID: AccountID,
  ): Promise<Result.Result<Error, List[]>> {
    const lists = [...this.#listData.values()].filter((list) =>
      list.getMemberIds().includes(accountID),
    );
    return Result.ok(lists);
  }

  async fetchListsByOwnerId(
    ownerId: AccountID,
  ): Promise<Result.Result<Error, List[]>> {
    const lists = [...this.#listData].filter(
      (list) => list[1].getOwnerId() === ownerId,
    );
    return Result.ok(lists.map((list) => list[1]));
  }

  async fetchListMembers(
    listId: ListID,
  ): Promise<Result.Result<Error, AccountID[]>> {
    const list = this.#listData.get(listId);
    if (!list) {
      return Result.err(new ListNotFoundError('Not found', { cause: null }));
    }
    return Result.ok(list.getMemberIds());
  }

  async appendListMember(list: List): Promise<Result.Result<Error, void>> {
    if (!this.#listData.has(list.getId())) {
      return Result.err(new ListNotFoundError('Not found', { cause: null }));
    }
    this.#listData.set(list.getId(), list);
    return Result.ok(undefined);
  }

  async removeListMember(
    listID: ListID,
    accountID: AccountID,
  ): Promise<Result.Result<Error, void>> {
    const list = this.#listData.get(listID);
    if (!list) {
      return Result.err(new ListNotFoundError('Not found', { cause: null }));
    }

    if (!list.getMemberIds().includes(accountID)) {
      return Result.err(
        new AccountNotFoundError('List member not found', { cause: null }),
      );
    }

    const updatedList = List.reconstruct({
      id: list.getId(),
      title: list.getTitle(),
      publicity: list.isPublic() ? 'PUBLIC' : 'PRIVATE',
      ownerId: list.getOwnerId(),
      memberIds: list.getMemberIds().filter((v) => v !== accountID),
      createdAt: list.getCreatedAt(),
    });
    this.#listData.set(listID, updatedList);
    return Result.ok(undefined);
  }

  reset(data: readonly List[] = [], notes: readonly Note[] = []) {
    this.#listData.clear();
    this.#notes.clear();
    this.#listData = new Map(data.map((v) => [v.getId(), v]));
    this.#notes = new Map(notes.map((v) => [v.getID(), v]));
  }
}
export const inMemoryListRepo = (data?: List[], notes?: Note[]) =>
  Ether.newEther(listRepoSymbol, () => new InMemoryListRepository(data, notes));

export class InMemoryBookmarkTimelineRepository implements BookmarkTimelineRepository {
  #data: Map<`${AccountID}_${NoteID}`, Bookmark>;

  constructor(data: readonly Bookmark[] = []) {
    this.#data = new Map(
      data.map((v) => [`${v.getAccountID()}_${v.getNoteID()}`, v]),
    );
  }

  async findByAccountID(
    id: AccountID,
    filter: BookmarkTimelineFilter,
  ): Promise<Result.Result<Error, NoteID[]>> {
    if (filter.afterId && filter.beforeId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const accountNotes = [...this.#data].filter(
      ([_, note]) => note.getAccountID() === id,
    );

    // NOTE: sort by NoteID
    accountNotes.sort((a, b) => (b[1].getNoteID() > a[1].getNoteID() ? 1 : -1));

    if (filter.afterId) {
      const afterIndex = accountNotes
        .reverse()
        .findIndex((bookmark) => bookmark[1].getNoteID() === filter.afterId);

      return Result.ok(
        accountNotes
          .slice(afterIndex)
          .reverse()
          .map((v) => v[1].getNoteID()),
      );
    }

    if (filter.beforeId) {
      const beforeIndex = accountNotes.findIndex(
        (bookmark) => bookmark[1].getNoteID() === filter.beforeId,
      );

      return Result.ok(
        accountNotes.slice(beforeIndex + 1).map((v) => v[1].getNoteID()),
      );
    }

    return Result.ok(accountNotes.slice(0, 20).map((v) => v[1].getNoteID()));
  }
}

const sortDirectNoteByCreatedAtDesc = (a: DirectNote, b: DirectNote): number =>
  b.getCreatedAt().getTime() - a.getCreatedAt().getTime();

export class InMemoryConversationRepository implements ConversationRepository {
  #data: DirectNote[];

  constructor(data?: DirectNote[]) {
    this.#data = data ?? [];
  }

  async findByAccountID(
    id: AccountID,
  ): Promise<Result.Result<Error, ConversationRecipient[]>> {
    const notes = this.#data.filter(
      (v) => v.getAuthorID() === id || v.getRecipientID() === id,
    );

    // K: counterpart account ID / V: conversation notes
    const recipientMap = new Map<AccountID, DirectNote[]>();
    for (const note of notes) {
      const counterpart =
        note.getAuthorID() === id ? note.getRecipientID() : note.getAuthorID();
      const existing = recipientMap.get(counterpart);
      if (existing) {
        existing.push(note);
      } else {
        recipientMap.set(counterpart, [note]);
      }
    }

    const res: ConversationRecipient[] = [...recipientMap].map(([k, v]) => {
      const latestNote = v.toSorted(sortDirectNoteByCreatedAtDesc)[0];
      if (!latestNote) throw new Error('Note not found');

      return {
        id: k,
        lastSentAt: latestNote.getCreatedAt(),
        latestNoteID: latestNote.getID(),
        latestNoteAuthor: latestNote.getAuthorID(),
      };
    });
    return Result.ok(res);
  }

  async findConversationNotes(
    accountID: AccountID,
    recipientID: AccountID,
    filter: ConversationNotesFilter,
  ): Promise<Result.Result<Error, DirectNote[]>> {
    const notes = this.#data
      .filter(
        (v) =>
          (v.getAuthorID() === accountID &&
            v.getRecipientID() === recipientID) ||
          (v.getAuthorID() === recipientID && v.getRecipientID() === accountID),
      )
      .toSorted(sortDirectNoteByCreatedAtDesc);

    if (!filter.cursor) {
      return Result.ok(notes.slice(0, filter.limit));
    }

    const cursorIndex = notes.findIndex((v) => v.getID() === filter.cursor?.id);
    if (cursorIndex === -1) return Result.ok([]);

    if (filter.cursor.type === 'before') {
      // Return notes older than cursor (later in desc-sorted array)
      return Result.ok(
        notes.slice(cursorIndex + 1, cursorIndex + 1 + filter.limit),
      );
    }

    // after: return notes newer than cursor (earlier in desc-sorted array)
    const start = Math.max(0, cursorIndex - filter.limit);
    return Result.ok(notes.slice(start, cursorIndex));
  }
}
