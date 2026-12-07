import { Ether, type Option, type Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import type { Medium, MediumID } from '../../drive/model/medium.ts';
import type { NoteReadScope } from '../policy/notePolicy.ts';
import type { Bookmark } from './bookmark.ts';
import type { DirectNote, DirectNoteID } from './directNote.ts';
import type { Note, NoteID } from './note.ts';
import type { Reaction, ReactionID } from './reaction.ts';
import type { RenoteStatus } from './renoteStatus.ts';

export interface NoteRepository {
  create(note: Note): Promise<Result.Result<Error, void>>;
  findByAuthorID(
    authorID: AccountID,
    limit: number,
  ): Promise<Option.Option<Note[]>>;
  findByID(id: NoteID): Promise<Option.Option<Note>>;
  /**
   * Returns NoteNotFoundError if the note became deleted or DIRECT after the scope was created.
   * Unlike {@link findByID}, query failures are returned as errors.
   */
  scopedFindByID(scope: NoteReadScope): Promise<Result.Result<Error, Note>>;
  /**
   * Find notes by id\
   * NOTE: Don't use this method to fetch timeline/list notes.
   *       use {@link TimelineRepository}.\
   * NOTE: Duplicate note IDs are ignored.
   * @param ids ID of the NOTE to be obtained
   * @returns {@link Note} sorted by CreatedAt, descending
   */
  findManyByIDs(ids: NoteID[]): Promise<Result.Result<Error, Note[]>>;
  deleteByID(id: NoteID): Promise<Result.Result<Error, void>>;
  fetchRenoteStatus(
    accountId: AccountID,
    noteIDs: readonly NoteID[],
  ): Promise<RenoteStatus[]>;
  scopedFetchRenoteStatus(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, boolean>>;
}
export const noteRepoSymbol = Ether.newEtherSymbol<NoteRepository>();

export interface BookmarkRepository {
  create(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Result.Result<Error, void>>;
  findByID(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Option.Option<Bookmark>>;
  deleteByID(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Result.Result<Error, void>>;
}
export const bookmarkRepoSymbol = Ether.newEtherSymbol<BookmarkRepository>();

export interface NoteAttachmentRepository {
  create(
    noteID: NoteID,
    attachmentFileID: readonly MediumID[],
  ): Promise<Result.Result<Error, void>>;
  findByNoteID(noteID: NoteID): Promise<Result.Result<Error, Medium[]>>;
  /** @returns {Promise<Result.Result<Error, Map<NoteID, Medium[]>>>} The result has an entry for every given ID, including notes without attachments. */
  findByNoteIDs(
    noteIDs: readonly NoteID[],
  ): Promise<Result.Result<Error, Map<NoteID, Medium[]>>>;
  scopedFindByNoteID(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Medium[]>>;
}
export const noteAttachmentRepoSymbol =
  Ether.newEtherSymbol<NoteAttachmentRepository>();

export interface ReactionRepository {
  create(reaction: Reaction): Promise<Result.Result<Error, void>>;
  findByID(id: ReactionID): Promise<Result.Result<Error, Reaction>>;
  findByCompositeID(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Result.Result<Error, Reaction>>;
  reactionsByAccount(id: AccountID): Promise<Result.Result<Error, Reaction[]>>;
  findByNoteID(id: NoteID): Promise<Result.Result<Error, Reaction[]>>;
  /** @returns {Promise<Result.Result<Error, Map<NoteID, Reaction[]>>>} The result has an entry for every given ID, including notes without reactions. */
  findByNoteIDs(
    noteIDs: readonly NoteID[],
  ): Promise<Result.Result<Error, Map<NoteID, Reaction[]>>>;
  scopedFindByNoteID(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Reaction[]>>;
  deleteByID(id: ReactionID): Promise<Result.Result<Error, void>>;
}
export const reactionRepoSymbol = Ether.newEtherSymbol<ReactionRepository>();

export interface DirectNoteRepository {
  create(note: DirectNote): Promise<Result.Result<Error, void>>;
  findByID(
    id: DirectNoteID,
  ): Promise<Result.Result<Error, Option.Option<DirectNote>>>;
  findByRecipientID(
    recipientID: AccountID,
  ): Promise<Result.Result<Error, DirectNote[]>>;
  deleteByID(id: DirectNoteID): Promise<Result.Result<Error, void>>;
}
export const directNoteRepoSymbol =
  Ether.newEtherSymbol<DirectNoteRepository>();

export interface DirectNoteAttachmentRepository {
  create(
    directNoteID: DirectNoteID,
    attachmentFileID: readonly MediumID[],
  ): Promise<Result.Result<Error, void>>;
  findByDirectNoteID(
    directNoteID: DirectNoteID,
  ): Promise<Result.Result<Error, Medium[]>>;
}
export const directNoteAttachmentRepoSymbol =
  Ether.newEtherSymbol<DirectNoteAttachmentRepository>();
