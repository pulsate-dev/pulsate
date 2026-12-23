import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import { Bookmark } from '../model/bookmark.ts';
import {
  NoteBookmarkAlreadyCreatedError,
  NoteNotFoundError,
} from '../model/errors.ts';
import type { Note, NoteID } from '../model/note.ts';
import {
  type BookmarkRepository,
  bookmarkRepoSymbol,
  type NoteRepository,
  noteRepoSymbol,
} from '../model/repository.ts';
import { type FetchService, fetchSymbol } from './fetch.ts';

export class CreateBookmarkService {
  readonly #bookmarkRepository: BookmarkRepository;
  readonly #noteRepository: NoteRepository;
  readonly #eventPublisher: EventPublisher;
  readonly #fetchService: FetchService;
  constructor(
    bookmarkRepository: BookmarkRepository,
    noteRepository: NoteRepository,
    eventPublisher: EventPublisher,
    fetchService: FetchService,
  ) {
    this.#bookmarkRepository = bookmarkRepository;
    this.#noteRepository = noteRepository;
    this.#eventPublisher = eventPublisher;
    this.#fetchService = fetchService;
  }

  async handle(
    noteID: NoteID,
    accountID: AccountID,
  ): Promise<Result.Result<Error, Note>> {
    return Cat.doT(Promise.resultMonad<Error>())
      .runWith(() =>
        this.#fetchService
          .authorizeNoteRead(noteID, {
            kind: 'account',
            accountId: accountID,
          })
          .then(Result.map(() => [])),
      )
      .addM(
        'result',
        this.#noteRepository
          .findByID(noteID)
          .then(
            Option.okOrElse(
              () => new NoteNotFoundError('Note not found', { cause: null }),
            ),
          ),
      )
      .runWith(() =>
        this.#bookmarkRepository
          .findByID({ noteID, accountID })
          .then(
            Option.mapOrElse<Result.Result<Error, never[]>>(() =>
              Result.ok([]),
            )(() =>
              Result.err(
                new NoteBookmarkAlreadyCreatedError(
                  'bookmark has already created',
                  { cause: null },
                ),
              ),
            ),
          ),
      )
      .addMWith('bookmark', () =>
        Promise.resolve(Bookmark.new({ noteID, accountID }, accountID)),
      )
      .runWith(() =>
        this.#bookmarkRepository
          .create({ noteID, accountID })
          .then(Result.map(() => [])),
      )
      .runWith(({ bookmark }) =>
        Promise.resultMonad<Error>().map(() => [])(
          this.#eventPublisher.publishMany(bookmark.pullEvents()),
        ),
      )
      .finish(({ result }) => result);
  }
}

export const createBookmarkSymbol =
  Ether.newEtherSymbol<CreateBookmarkService>();
export const createBookmark = Ether.newEther(
  createBookmarkSymbol,
  ({ bookmarkRepository, noteRepository, eventPublisher, fetchService }) =>
    new CreateBookmarkService(
      bookmarkRepository,
      noteRepository,
      eventPublisher,
      fetchService,
    ),
  {
    bookmarkRepository: bookmarkRepoSymbol,
    noteRepository: noteRepoSymbol,
    eventPublisher: eventPublisherSymbol,
    fetchService: fetchSymbol,
  },
);
