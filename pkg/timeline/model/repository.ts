import { Ether, type Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import type { DirectNote, DirectNoteID } from '../../notes/model/directNote.ts';
import type { Note, NoteID } from '../../notes/model/note.ts';
import type { List, ListID } from './list.ts';

export interface FetchAccountTimelineFilter {
  id: AccountID;
  /** @default false */
  hasAttachment: boolean;
  /** @default false */
  noNsfw: boolean;
  /**
   * @default undefined
   * @description if undefined, Retrieved from latest notes\
   * NOTE: Only one of beforeID/afterID can be set.
   */
  beforeId?: NoteID;
  /**
   * @default undefined
   * @description if undefined, Retrieved from oldest notes\
   * NOTE: Only one of beforeID/afterID can be set.
   */
  afterId?: NoteID;
}
export type FetchHomeTimelineFilter = Omit<FetchAccountTimelineFilter, 'id'>;
export type FetchListTimelineFilter = Omit<FetchAccountTimelineFilter, 'id'>;
export interface FetchLatestNotesFilter {
  authorIDs: readonly AccountID[];
  /** Whether FOLLOWERS notes are fetched */
  includeFollowersNotes: boolean;
  limit: number;
}

export interface TimelineRepository {
  /**
   * @description Fetch account timeline
   * @param accountId ID of the account from which the Note is obtained
   * @param filter Filter for fetching notes
   * */
  getAccountTimeline(
    accountId: AccountID,
    filter: FetchAccountTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>>;

  /**
   * @description Fetch home timeline
   * @param noteIDs IDs of the notes to be fetched
   * @param filter Filter for fetching notes
   * @return {@link Note}[] list of home timeline Notes, sorted by CreatedAt descending
   * */
  getHomeTimeline(
    noteIDs: readonly NoteID[],
    filter: FetchHomeTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>>;

  /**
   * @description Fetch public timeline
   * @param filter Filter for fetching notes
   * @return {@link Note}[] list of public Notes, sorted by CreatedAt descending
   * */
  getPublicTimeline(
    filter: FetchHomeTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>>;

  /**
   * @description Fetch list timeline
   * @param noteId IDs of the notes to be fetched
   * @param filter Filter for fetching notes
   * @return {@link Note}[] list of Notes, sorted by CreatedAt descending
   * */
  fetchListTimeline(
    noteId: readonly NoteID[],
    filter: FetchListTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>>;

  /**
   * @description Fetch the latest notes written by any of the authors, except DIRECT notes
   * @param filter Filter for fetching notes
   * @return {@link Note}[] sorted by CreatedAt descending
   * */
  fetchLatestNotes(
    filter: FetchLatestNotesFilter,
  ): Promise<Result.Result<Error, Note[]>>;
}
export const timelineRepoSymbol = Ether.newEtherSymbol<TimelineRepository>();

/** Maximum number of notes kept in a timeline cache */
export const TIMELINE_CACHE_LIMIT = 300;

export type CacheObjectKey =
  `timeline:${'home' | 'list'}:${AccountID | ListID}`;
/** Records that a timeline was built, even if it has no note to cache */
export type CacheBuiltMarkerKey = `${CacheObjectKey}:built`;
export interface TimelineNotesCacheRepository {
  addNotesToHomeTimeline(
    accountID: AccountID,
    notes: readonly Note[],
  ): Promise<Result.Result<Error, void>>;

  addNotesToList(
    listID: ListID,
    notes: readonly Note[],
  ): Promise<Result.Result<Error, void>>;

  /**
   * Whether the home timeline was built by {@link replaceHomeTimeline}.
   * NOTE: Pushed notes alone do not build a timeline, because older notes are missing from it.
   */
  isHomeTimelineBuilt(
    accountID: AccountID,
  ): Promise<Result.Result<Error, boolean>>;

  /** Whether the list timeline was built by {@link replaceListTimeline}. */
  isListTimelineBuilt(listID: ListID): Promise<Result.Result<Error, boolean>>;

  /** Discards the cached notes and caches the given ones instead. */
  replaceHomeTimeline(
    accountID: AccountID,
    notes: readonly Note[],
  ): Promise<Result.Result<Error, void>>;

  /** Discards the cached notes and caches the given ones instead. */
  replaceListTimeline(
    listID: ListID,
    notes: readonly Note[],
  ): Promise<Result.Result<Error, void>>;

  /** Returns the cached note IDs, newest first. */
  getListTimeline(listID: ListID): Promise<Result.Result<Error, NoteID[]>>;

  /** Returns the cached note IDs, newest first. */
  getHomeTimeline(
    accountID: AccountID,
  ): Promise<Result.Result<Error, NoteID[]>>;

  /**
   * @description Delete notes from home timeline
   * @param accountID
   * @param noteIDs
   */
  deleteNotesFromHomeTimeline(
    accountID: AccountID,
    noteIDs: NoteID[],
  ): Promise<Result.Result<Error, void>>;
  /**
   * @description Delete notes from list timeline
   * @param listID
   * @param noteIDs
   */
  deleteNotesFromListTimeline(
    listID: ListID,
    noteIDs: NoteID[],
  ): Promise<Result.Result<Error, void>>;
}
export const timelineNotesCacheRepoSymbol =
  Ether.newEtherSymbol<TimelineNotesCacheRepository>();

export interface ListRepository {
  create(list: List): Promise<Result.Result<Error, void>>;
  fetchList(listId: ListID): Promise<Result.Result<Error, List>>;
  fetchListsByOwnerId(
    ownerId: AccountID,
  ): Promise<Result.Result<Error, List[]>>;
  fetchListMembers(listId: ListID): Promise<Result.Result<Error, AccountID[]>>;
  /**
   * @description Fetch lists by member account ID
   * @param accountID ID of the account to which the list belongs
   */
  fetchListsByMemberAccountID(
    accountID: AccountID,
  ): Promise<Result.Result<Error, List[]>>;

  /**
   * @description Append account to list
   * @param list Updated list with new member already added
   */
  appendListMember(list: List): Promise<Result.Result<Error, void>>;
  /**
   * @description Remove account from list
   * @param listID
   * @param accountID
   */
  removeListMember(
    listID: ListID,
    accountID: AccountID,
  ): Promise<Result.Result<Error, void>>;

  deleteById(listId: ListID): Promise<Result.Result<Error, void>>;
  edit(list: List): Promise<Result.Result<Error, void>>;
}
export const listRepoSymbol = Ether.newEtherSymbol<ListRepository>();

export type BookmarkTimelineFilter = Omit<FetchAccountTimelineFilter, 'id'>;

export interface BookmarkTimelineRepository {
  findByAccountID(
    id: AccountID,
    filter: BookmarkTimelineFilter,
  ): Promise<Result.Result<Error, NoteID[]>>;
}
export const bookmarkTimelineRepoSymbol =
  Ether.newEtherSymbol<BookmarkTimelineRepository>();

export interface ConversationRecipient {
  id: AccountID;
  /**
   * @desc Time the last message was sent
   */
  lastSentAt: Date;
  latestNoteID: DirectNoteID;
  latestNoteAuthor: AccountID;
}

export interface ConversationNotesCursor {
  type: 'before' | 'after';
  id: DirectNoteID;
}

export interface ConversationNotesFilter {
  /** @default 20 */
  limit: number;
  /**
   * @description Cursor for pagination
   * - before: Retrieved from notes before this ID
   * - after: Retrieved from notes after this ID
   * - undefined: Retrieved from latest notes
   */
  cursor?: ConversationNotesCursor;
}

export interface ConversationRepository {
  /**
   *  @description
   *  Returns the list of {@link ConversationRecipient} that have sent and received direct notes.
   *  The sorting order is chronological (newest to oldest).
   *  NOTE: If the account has not sent or received any direct notes, an empty array is returned.
   *
   *  @returns {@link ConversationRecipient}[]
   */
  findByAccountID(
    id: AccountID,
  ): Promise<Result.Result<Error, ConversationRecipient[]>>;

  /**
   * @description Fetch direct notes exchanged between two accounts.
   * @param accountID The account ID of the current user
   * @param recipientID The account ID of the conversation partner
   * @param filter Pagination options
   * @returns {@link DirectNote}[] sorted by createdAt descending
   */
  findConversationNotes(
    accountID: AccountID,
    recipientID: AccountID,
    filter: ConversationNotesFilter,
  ): Promise<Result.Result<Error, DirectNote[]>>;
}
export const conversationRepoSymbol =
  Ether.newEtherSymbol<ConversationRepository>();
