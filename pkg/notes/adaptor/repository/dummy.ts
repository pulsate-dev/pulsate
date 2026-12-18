import { Ether, Option, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../../accounts/model/account.ts';
import type { Medium, MediumID } from '../../../drive/model/medium.ts';
import { Bookmark } from '../../model/bookmark.ts';
import {
  NoteAlreadyReactedError,
  NoteNotFoundError,
  NoteNotReactedYetError,
} from '../../model/errors.ts';
import type { Note, NoteID } from '../../model/note.ts';
import type { Reaction, ReactionID } from '../../model/reaction.ts';
import { RenoteStatus } from '../../model/renoteStatus.ts';
import {
  type BookmarkRepository,
  bookmarkRepoSymbol,
  type NoteAttachmentRepository,
  type NoteRepository,
  noteAttachmentRepoSymbol,
  noteRepoSymbol,
  type ReactionRepository,
  reactionRepoSymbol,
} from '../../model/repository.ts';
import type { NoteReadScope } from '../../policy/notePolicy.ts';

export class InMemoryNoteRepository implements NoteRepository {
  readonly #notes: Map<NoteID, Note>;

  constructor(notes: Note[] = []) {
    this.#notes = new Map(notes.map((note) => [note.getID(), note]));
  }

  async create(note: Note): Promise<Result.Result<Error, void>> {
    this.#notes.set(note.getID(), note);
    return Result.ok(undefined);
  }

  async deleteByID(id: NoteID): Promise<Result.Result<Error, void>> {
    const target = await this.findByID(id);
    if (Option.isNone(target)) {
      return Result.err(new Error('note not found'));
    }

    this.#notes.delete(Option.unwrap(target).getID());
    return Result.ok(undefined);
  }

  findByAuthorID(
    authorID: AccountID,
    limit: number,
  ): Promise<Option.Option<Note[]>> {
    const res = [...this.#notes.values()].filter(
      (note) => note.getAuthorID() === authorID,
    );
    if (res.length === 0) {
      return Promise.resolve(Option.none());
    }
    return Promise.resolve(
      Option.some(
        res
          .sort((a, b) => (a.getCreatedAt() < b.getCreatedAt() ? 1 : -1))
          .slice(0, limit),
      ),
    );
  }

  findByID(id: NoteID): Promise<Option.Option<Note>> {
    const res = this.#notes.get(id);
    if (!res) {
      return Promise.resolve(Option.none());
    }
    return Promise.resolve(Option.some(res));
  }

  async scopedFindByID(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Note>> {
    const note = this.#notes.get(scope.getNoteID());
    if (
      !note ||
      Option.isSome(note.getDeletedAt()) ||
      note.getVisibility() === 'DIRECT'
    ) {
      return Result.err(
        new NoteNotFoundError('Note not found', {
          cause: { noteID: scope.getNoteID() },
        }),
      );
    }
    return Result.ok(note);
  }

  async findManyByIDs(ids: NoteID[]): Promise<Result.Result<Error, Note[]>> {
    const notes = [...new Set(ids)]
      .map((id) => this.#notes.get(id))
      .filter((v) => v !== undefined);
    if (notes.length === 0) {
      return Result.err(new Error('note not found'));
    }

    return Result.ok(
      notes.sort((a, b) => (a.getCreatedAt() < b.getCreatedAt() ? 1 : -1)),
    );
  }

  async fetchRenoteStatus(
    accountId: AccountID,
    noteIDs: readonly NoteID[],
  ): Promise<RenoteStatus[]> {
    return noteIDs.map((noteID) => {
      return RenoteStatus.new(
        accountId,
        noteID,
        [...this.#notes.values()].some(
          (note) =>
            note.getAuthorID() === accountId &&
            Option.isSome(note.getOriginalNoteID()) &&
            Option.unwrap(note.getOriginalNoteID()) === noteID,
        ),
      );
    });
  }

  async scopedFetchRenoteStatus(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, boolean>> {
    const principal = scope.getPrincipal();
    if (principal.kind === 'anonymous') {
      return Result.ok(false);
    }

    const [status] = await this.fetchRenoteStatus(principal.accountId, [
      scope.getNoteID(),
    ]);
    return Result.ok(status?.getIsRenoted() ?? false);
  }
}
export const inMemoryNoteRepo = (note: Note[]) =>
  Ether.newEther(noteRepoSymbol, () => new InMemoryNoteRepository(note));

export class InMemoryBookmarkRepository implements BookmarkRepository {
  readonly #bookmarks: Map<[NoteID, AccountID], Bookmark>;

  private equalID(a: [NoteID, AccountID], b: [NoteID, AccountID]): boolean {
    return a[0] === b[0] && a[1] === b[1];
  }

  constructor(bookmarks: Bookmark[] = []) {
    this.#bookmarks = new Map(
      bookmarks.map((bookmark) => [
        [bookmark.getNoteID(), bookmark.getAccountID()],
        bookmark,
      ]),
    );
  }

  reset(bookmarks: readonly Bookmark[] = []): void {
    this.#bookmarks.clear();
    for (const bookmark of bookmarks) {
      this.#bookmarks.set(
        [bookmark.getNoteID(), bookmark.getAccountID()],
        bookmark,
      );
    }
  }

  async create(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Result.Result<Error, void>> {
    const bookmark = Bookmark.reconstruct(id);
    this.#bookmarks.set([id.noteID, id.accountID], bookmark);
    return Result.ok(undefined);
  }

  async deleteByID(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Result.Result<Error, void>> {
    const key = Array.from(this.#bookmarks.keys()).find((k) =>
      this.equalID(k, [id.noteID, id.accountID]),
    );

    if (!key) {
      return Result.err(new Error('bookmark not found'));
    }

    this.#bookmarks.delete(key);
    return Result.ok(undefined);
  }

  async findByID(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Option.Option<Bookmark>> {
    const bookmark = Array.from(this.#bookmarks.entries()).find((v) =>
      this.equalID(v[0], [id.noteID, id.accountID]),
    );
    if (!bookmark) {
      return Promise.resolve(Option.none());
    }
    return Promise.resolve(Option.some(bookmark[1]));
  }

  async findByAccountID(id: AccountID): Promise<Option.Option<Bookmark[]>> {
    const bookmarks = Array.from(this.#bookmarks.entries())
      .filter((v) => v[0][1] === id)
      .map((v) => v[1]);

    if (bookmarks.length === 0) {
      return Promise.resolve(Option.none());
    }

    return Promise.resolve(Option.some(bookmarks));
  }
}
export const inMemoryBookmarkRepo = (bookmarks: Bookmark[]) =>
  Ether.newEther(
    bookmarkRepoSymbol,
    () => new InMemoryBookmarkRepository(bookmarks),
  );

export class InMemoryNoteAttachmentRepository
  implements NoteAttachmentRepository
{
  readonly #attachments: Map<NoteID, MediumID[]>;
  readonly #medium: Map<MediumID, Medium>;

  constructor(medium: Medium[], attachments: [NoteID, MediumID[]][]) {
    this.#attachments = new Map(attachments);
    this.#medium = new Map(medium.map((m) => [m.getId(), m]));
  }

  async create(
    noteID: NoteID,
    attachmentFileID: MediumID[],
  ): Promise<Result.Result<Error, void>> {
    if (!attachmentFileID.every((v) => this.#medium.has(v))) {
      return Result.err(new Error('medium not found'));
    }

    this.#attachments.set(noteID, attachmentFileID);
    return Result.ok(undefined);
  }

  async findByNoteID(noteID: NoteID): Promise<Result.Result<Error, Medium[]>> {
    const attachment = this.#attachments.get(noteID);
    if (!attachment) {
      // NOTE: If no attachment exists, return an empty array
      return Result.ok([]);
    }

    // ToDo: make filter more safe (may be fix at TypeScript 5.4)
    const res = attachment
      .map((id) => this.#medium.get(id))
      .filter((v): v is Medium => Boolean(v));
    return Result.ok(res);
  }

  async findByNoteIDs(
    noteIDs: readonly NoteID[],
  ): Promise<Result.Result<Error, Map<NoteID, Medium[]>>> {
    const res = new Map<NoteID, Medium[]>();
    for (const noteID of noteIDs) {
      const attachments = await this.findByNoteID(noteID);
      if (Result.isErr(attachments)) {
        return attachments;
      }
      res.set(noteID, Result.unwrap(attachments));
    }
    return Result.ok(res);
  }

  // NOTE: The in-memory store keeps no deletion state and removes records physically, so filtering by note ID is enough.
  async scopedFindByNoteID(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Medium[]>> {
    return this.findByNoteID(scope.getNoteID());
  }
}
export const inMemoryNoteAttachmentRepo = (
  medium: Medium[],
  attachments: [NoteID, MediumID[]][],
) =>
  Ether.newEther(
    noteAttachmentRepoSymbol,
    () => new InMemoryNoteAttachmentRepository(medium, attachments),
  );

export class InMemoryReactionRepository implements ReactionRepository {
  readonly #reactions: Map<ReactionID, Reaction>;

  constructor(reactions: Reaction[] = []) {
    this.#reactions = new Map(
      reactions.map((reaction) => [reaction.getID(), reaction]),
    );
  }

  async create(reaction: Reaction): Promise<Result.Result<Error, void>> {
    if (
      Result.isOk(
        await this.findByCompositeID({
          noteID: reaction.getNoteID(),
          accountID: reaction.getAccountID(),
        }),
      )
    ) {
      return Result.err(
        new NoteAlreadyReactedError('already reacted', { cause: null }),
      );
    }

    this.#reactions.set(reaction.getID(), reaction);
    return Result.ok(undefined);
  }

  async findByCompositeID(id: {
    accountID: AccountID;
    noteID: NoteID;
  }): Promise<Result.Result<Error, Reaction>> {
    const reaction = Array.from(this.#reactions.entries()).find(
      (v) =>
        v[1].getAccountID() === id.accountID && v[1].getNoteID() === id.noteID,
    );
    if (!reaction) {
      return Result.err(
        new NoteNotReactedYetError('reaction not found', { cause: null }),
      );
    }

    return Result.ok(reaction[1]);
  }

  async findByID(id: ReactionID): Promise<Result.Result<Error, Reaction>> {
    const reaction = this.#reactions.get(id);
    if (!reaction) {
      return Result.err(
        new NoteNotReactedYetError('reaction not found', { cause: null }),
      );
    }
    return Result.ok(reaction);
  }

  async reactionsByAccount(
    id: AccountID,
  ): Promise<Result.Result<Error, Reaction[]>> {
    const reactions = Array.from(this.#reactions.entries())
      .filter((v) => v[1].getAccountID() === id)
      .map((v) => v[1]);

    return Result.ok(reactions);
  }
  async findByNoteID(id: NoteID): Promise<Result.Result<Error, Reaction[]>> {
    const reactions = [...this.#reactions.entries()]
      .filter((v) => v[1].getNoteID() === id)
      .map((v) => v[1]);
    return Result.ok(reactions);
  }
  async findByNoteIDs(
    noteIDs: readonly NoteID[],
  ): Promise<Result.Result<Error, Map<NoteID, Reaction[]>>> {
    const res = new Map<NoteID, Reaction[]>(noteIDs.map((id) => [id, []]));
    for (const reaction of this.#reactions.values()) {
      res.get(reaction.getNoteID())?.push(reaction);
    }
    return Result.ok(res);
  }
  // NOTE: The in-memory store removes reactions physically, so filtering by note ID is enough.
  async scopedFindByNoteID(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Reaction[]>> {
    return this.findByNoteID(scope.getNoteID());
  }
  async deleteByID(id: ReactionID): Promise<Result.Result<Error, void>> {
    if (!this.#reactions.has(id))
      return Result.err(
        new NoteNotReactedYetError('reaction not found', { cause: null }),
      );

    this.#reactions.delete(id);

    return Result.ok(undefined);
  }
}
export const inMemoryReactionRepo = (reactions: Reaction[]) =>
  Ether.newEther(
    reactionRepoSymbol,
    () => new InMemoryReactionRepository(reactions),
  );
