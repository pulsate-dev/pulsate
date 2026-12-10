import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import { AccountNotFoundError } from '../../accounts/model/errors.ts';
import type { Medium } from '../../drive/model/medium.ts';
import {
  type AccountModuleFacade,
  accountModuleFacadeSymbol,
} from '../../intermodule/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import { NoteNotFoundError } from '../model/errors.ts';
import type { Note, NoteID } from '../model/note.ts';
import type { Reaction } from '../model/reaction.ts';
import type { RenoteStatus } from '../model/renoteStatus.ts';
import {
  type NoteAttachmentRepository,
  type NoteRepository,
  noteAttachmentRepoSymbol,
  noteRepoSymbol,
  type ReactionRepository,
  reactionRepoSymbol,
} from '../model/repository.ts';
import {
  NoteAction,
  NotePolicy,
  type NoteReadScope,
  requiredFollowRelation,
} from '../policy/notePolicy.ts';

export class FetchService {
  readonly #noteRepository: NoteRepository;
  readonly #accountModule: AccountModuleFacade;
  readonly #noteAttachmentRepository: NoteAttachmentRepository;
  readonly #reactionRepository: ReactionRepository;
  constructor(
    noteRepository: NoteRepository,
    accountModule: AccountModuleFacade,
    noteAttachmentRepository: NoteAttachmentRepository,
    reactionRepository: ReactionRepository,
  ) {
    this.#noteRepository = noteRepository;
    this.#accountModule = accountModule;
    this.#noteAttachmentRepository = noteAttachmentRepository;
    this.#reactionRepository = reactionRepository;
  }

  async fetchNoteByID(noteID: NoteID): Promise<Option.Option<Note>> {
    return Cat.doT(Promise.monadT(Option.traversableMonad))
      .addM(
        'note',
        this.#noteRepository
          .findByID(noteID)
          .then(
            Option.andThen((note) =>
              Option.mapOr<Option.Option<Note>>(Option.some(note))(() =>
                Option.none(),
              )(note.getDeletedAt()),
            ),
          ),
      )
      .addMWith('account', ({ note }) =>
        this.#accountModule
          .fetchAccount(note.getAuthorID())
          .then(Result.optionOk),
      )
      .when(
        ({ account }) => account.isFrozen(),
        () => Promise.resolve(Option.none()),
      )
      .finish(({ note }) => note);
  }

  /**
   * Decides whether the principal can read the note and returns the scope required by the scoped fetches.
   * Denied and missing notes both return NoteNotFoundError.
   */
  async authorizeNoteRead(
    noteID: NoteID,
    principal: Principal<AccountID>,
  ): Promise<Result.Result<Error, NoteReadScope>> {
    const monad = Promise.resultMonad<Error>();
    const notFound = () =>
      new NoteNotFoundError('Note not found', { cause: { noteID } });

    return Cat.doT(monad)
      .addM(
        'note',
        this.#noteRepository.findByID(noteID).then(Option.okOrElse(notFound)),
      )
      .addMWith('author', ({ note }) =>
        this.#accountModule
          .fetchAccount(note.getAuthorID())
          .then(
            Result.mapErr((e: Error) =>
              e instanceof AccountNotFoundError ? notFound() : e,
            ),
          ),
      )
      .addMWith('isFollowingAuthor', ({ note }) =>
        Option.mapOr<Promise<Result.Result<Error, boolean>>>(
          Promise.resolve(Result.ok(false)),
        )(({ fromID, targetID }: { fromID: AccountID; targetID: AccountID }) =>
          this.#accountModule.isFollowing(fromID, targetID),
        )(requiredFollowRelation(principal, note)),
      )
      .addMWith('scope', ({ note, author, isFollowingAuthor }) =>
        Promise.resolve(
          NotePolicy.authorize(principal, NoteAction.read, note, {
            isAuthorFrozen: author.isFrozen(),
            isFollowingAuthor,
          }),
        ),
      )
      .finish(({ scope }) => scope);
  }

  async scopedFetchNote(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Note>> {
    return await this.#noteRepository.scopedFindByID(scope);
  }

  async scopedFetchNoteAttachments(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Medium[]>> {
    return await this.#noteAttachmentRepository.scopedFindByNoteID(scope);
  }

  async scopedFetchNoteReactions(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Reaction[]>> {
    return await this.#reactionRepository.scopedFindByNoteID(scope);
  }

  /** Always false for anonymous principals. */
  async scopedFetchRenoteStatus(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, boolean>> {
    return await this.#noteRepository.scopedFetchRenoteStatus(scope);
  }

  async fetchNotesByID(
    noteIDs: NoteID[],
  ): Promise<Result.Result<Error, Note[]>> {
    return await this.#noteRepository.findManyByIDs(noteIDs);
  }

  async fetchNoteAttachments(
    noteID: NoteID,
  ): Promise<Result.Result<Error, Medium[]>> {
    return await this.#noteAttachmentRepository.findByNoteID(noteID);
  }

  async fetchNoteReactions(
    noteID: NoteID,
  ): Promise<Result.Result<Error, Reaction[]>> {
    return await this.#reactionRepository.findByNoteID(noteID);
  }

  async fetchNoteAttachmentsByNoteIDs(
    noteIDs: readonly NoteID[],
  ): Promise<Result.Result<Error, Map<NoteID, Medium[]>>> {
    return await this.#noteAttachmentRepository.findByNoteIDs(noteIDs);
  }

  async fetchNoteReactionsByNoteIDs(
    noteIDs: readonly NoteID[],
  ): Promise<Result.Result<Error, Map<NoteID, Reaction[]>>> {
    return await this.#reactionRepository.findByNoteIDs(noteIDs);
  }

  async fetchRenoteStatus(
    accountID: AccountID,
    noteIDs: readonly NoteID[],
  ): Promise<RenoteStatus[]> {
    return await this.#noteRepository.fetchRenoteStatus(accountID, noteIDs);
  }
}

export const fetchSymbol = Ether.newEtherSymbol<FetchService>();
export const fetch = Ether.newEther(
  fetchSymbol,
  ({
    noteRepository,
    accountModule,
    noteAttachmentRepository,
    reactionRepository,
  }) =>
    new FetchService(
      noteRepository,
      accountModule,
      noteAttachmentRepository,
      reactionRepository,
    ),
  {
    noteRepository: noteRepoSymbol,
    accountModule: accountModuleFacadeSymbol,
    noteAttachmentRepository: noteAttachmentRepoSymbol,
    reactionRepository: reactionRepoSymbol,
  },
);
