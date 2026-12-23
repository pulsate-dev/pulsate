import { Cat, Ether, Promise, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import { AccountNotFoundError } from '../../accounts/model/errors.ts';
import type { MediumID } from '../../drive/model/medium.ts';
import {
  type AccountModuleFacade,
  accountModuleFacadeSymbol,
} from '../../intermodule/account.ts';
import {
  type MediaModuleFacade,
  mediaModuleFacadeSymbol,
} from '../../intermodule/media.ts';
import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import {
  type Clock,
  clockSymbol,
  type SnowflakeIDGenerator,
  snowflakeIDGeneratorSymbol,
} from '../../internal/id/mod.ts';
import { DirectNote, type DirectNoteID } from '../model/directNote.ts';
import { NoteInsufficientPermissionError } from '../model/errors.ts';
import {
  type DirectNoteAttachmentRepository,
  type DirectNoteRepository,
  directNoteAttachmentRepoSymbol,
  directNoteRepoSymbol,
} from '../model/repository.ts';
import { verifyAttachmentOwnership } from './verifyAttachmentOwnership.ts';

export class CreateDirectNoteService {
  readonly #deps: {
    directNoteRepository: DirectNoteRepository;
    directNoteAttachmentRepository: DirectNoteAttachmentRepository;
    idGenerator: SnowflakeIDGenerator;
    clock: Clock;
    accountModule: AccountModuleFacade;
    mediaModule: MediaModuleFacade;
    eventPublisher: EventPublisher;
  };
  constructor(deps: {
    directNoteRepository: DirectNoteRepository;
    directNoteAttachmentRepository: DirectNoteAttachmentRepository;
    idGenerator: SnowflakeIDGenerator;
    clock: Clock;
    accountModule: AccountModuleFacade;
    mediaModule: MediaModuleFacade;
    eventPublisher: EventPublisher;
  }) {
    this.#deps = deps;
  }

  async handle(
    content: string,
    contentsWarningComment: string,
    authorID: AccountID,
    recipientID: AccountID,
    attachmentFileID: MediumID[],
  ): Promise<Result.Result<Error, DirectNote>> {
    const now = this.#deps.clock.now();

    return Cat.doT(Promise.resultMonad<Error>())
      .runWith(() =>
        this.#deps.accountModule
          .fetchAccount(authorID)
          .then(
            Result.mapErr(
              () =>
                new AccountNotFoundError('Author not found', { cause: null }),
            ),
          )
          .then(
            Result.andThen((author) =>
              author.isFrozen()
                ? Result.err(
                    new NoteInsufficientPermissionError('Account is frozen', {
                      cause: null,
                    }),
                  )
                : Result.ok([]),
            ),
          ),
      )
      .runWith(() =>
        this.#deps.accountModule
          .fetchAccount(recipientID)
          .then(
            Result.mapErr(
              () =>
                new AccountNotFoundError('Recipient not found', {
                  cause: null,
                }),
            ),
          )
          .then(Result.map(() => [])),
      )
      .runWith(() =>
        verifyAttachmentOwnership(
          this.#deps.mediaModule,
          authorID,
          attachmentFileID,
        ).then(Result.map(() => [])),
      )
      .addM(
        'id',
        Promise.resolve(this.#deps.idGenerator.generate<DirectNote>()),
      )
      .addMWith('note', ({ id }) =>
        Promise.resolve(
          DirectNote.new(
            {
              id: id as DirectNoteID,
              authorID,
              recipientID,
              content,
              contentsWarningComment,
              attachmentFileID,
              createdAt: new Date(Number(now)),
            },
            authorID,
          ),
        ),
      )
      .runWith(({ note }) =>
        this.#deps.directNoteRepository.create(note).then(Result.map(() => [])),
      )
      .when(
        () => attachmentFileID.length !== 0,
        ({ note }) =>
          this.#deps.directNoteAttachmentRepository
            .create(note.getID(), note.getAttachmentFileID())
            .then(Result.map(() => [])),
      )
      .runWith(({ note }) =>
        Promise.resultMonad<Error>().map(() => [])(
          this.#deps.eventPublisher.publishMany(note.pullEvents()),
        ),
      )
      .finish(({ note }) => note);
  }
}

export const createDirectNoteServiceSymbol =
  Ether.newEtherSymbol<CreateDirectNoteService>();
export const createDirectNoteService = Ether.newEther(
  createDirectNoteServiceSymbol,
  (deps) => new CreateDirectNoteService(deps),
  {
    directNoteRepository: directNoteRepoSymbol,
    directNoteAttachmentRepository: directNoteAttachmentRepoSymbol,
    idGenerator: snowflakeIDGeneratorSymbol,
    clock: clockSymbol,
    accountModule: accountModuleFacadeSymbol,
    mediaModule: mediaModuleFacadeSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
