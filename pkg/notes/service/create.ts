import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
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
import { checkVisibilityForSilencedActor } from '../model/createDomainService.ts';
import {
  NoteInsufficientPermissionError,
  NoteVisibilityInvalidError,
} from '../model/errors.ts';
import { Note, type NoteID, type NoteVisibility } from '../model/note.ts';
import {
  type NoteAttachmentRepository,
  type NoteRepository,
  noteAttachmentRepoSymbol,
  noteRepoSymbol,
} from '../model/repository.ts';
import { fetchActor } from './fetchActor.ts';
import { verifyAttachmentOwnership } from './verifyAttachmentOwnership.ts';

export class CreateService {
  async handle(
    content: string,
    contentsWarningComment: string,
    authorID: AccountID,
    attachmentFileID: MediumID[],
    visibility: NoteVisibility,
  ): Promise<Result.Result<Error, Note>> {
    if (visibility === 'DIRECT') {
      return Result.err(
        new NoteVisibilityInvalidError(
          'Direct notes must use CreateDirectNoteService',
          { cause: null },
        ),
      );
    }

    const now = this.#deps.clock.now();

    return (
      Cat.doT(Promise.resultMonad<Error>())
        .addM('actor', fetchActor(this.#deps.accountModule, authorID))
        .runWith(({ actor }) =>
          Promise.resolve(
            actor.isFrozen()
              ? Result.err(
                  new NoteInsufficientPermissionError('Account is frozen', {
                    cause: null,
                  }),
                )
              : Result.ok([]),
          ),
        )
        .runWith(({ actor }) =>
          Promise.resolve(
            checkVisibilityForSilencedActor(actor.isSilenced(), visibility),
          ).then(Result.map(() => [])),
        )
        .runWith(() =>
          verifyAttachmentOwnership(
            this.#deps.mediaModule,
            authorID,
            attachmentFileID,
          ).then(Result.map(() => [])),
        )
        .addM('id', Promise.resolve(this.#deps.idGenerator.generate<Note>()))
        .addMWith('note', ({ id }) =>
          Promise.resolve(
            Note.new(
              {
                id: id as NoteID,
                content: content,
                contentsWarningComment: contentsWarningComment,
                createdAt: new Date(Number(now)),
                sendTo: Option.none(),
                originalNoteID: Option.none(),
                attachmentFileID: attachmentFileID,
                visibility: visibility,
                authorID: authorID,
              },
              authorID,
            ),
          ),
        )
        .runWith(({ note }) =>
          this.#deps.noteRepository.create(note).then(Result.map(() => [])),
        )
        .when(
          () => attachmentFileID.length !== 0,
          ({ note }) =>
            this.#deps.noteAttachmentRepository
              .create(note.getID(), note.getAttachmentFileID())
              .then(Result.map(() => [])),
        )
        .runWith(({ note }) =>
          this.#deps.eventPublisher
            .publishMany(note.pullEvents())
            .then(() => Result.ok([])),
        )
        // NOTE: In dev mode, notify the TimelineRepository about note creation.
        .runWith(({ note }) =>
          this.notifyToSubscribers(note).then(() => Result.ok([])),
        )
        .finish(({ note }) => note)
    );
  }
  readonly #deps: {
    noteRepository: NoteRepository;
    idGenerator: SnowflakeIDGenerator;
    noteAttachmentRepository: NoteAttachmentRepository;
    accountModule: AccountModuleFacade;
    mediaModule: MediaModuleFacade;
    clock: Clock;
    eventPublisher: EventPublisher;
  };
  constructor(deps: {
    noteRepository: NoteRepository;
    idGenerator: SnowflakeIDGenerator;
    noteAttachmentRepository: NoteAttachmentRepository;
    accountModule: AccountModuleFacade;
    mediaModule: MediaModuleFacade;
    clock: Clock;
    eventPublisher: EventPublisher;
  }) {
    this.#deps = deps;
  }

  #subscribers: Array<(note: Note) => Promise<void>> = [];

  /**
   * @description Subscribe to note creation events (for development use only)
   * @param callBack
   */
  subscribeNoteCreated(callBack: (note: Note) => Promise<void>) {
    this.#subscribers.push(callBack);
  }

  private async notifyToSubscribers(note: Note) {
    await Promise.allSettled(this.#subscribers.map((s) => s(note)));
  }
}
export const createServiceSymbol = Ether.newEtherSymbol<CreateService>();
export const createService = Ether.newEther(
  createServiceSymbol,
  (deps) => new CreateService(deps),
  {
    noteRepository: noteRepoSymbol,
    idGenerator: snowflakeIDGeneratorSymbol,
    noteAttachmentRepository: noteAttachmentRepoSymbol,
    accountModule: accountModuleFacadeSymbol,
    mediaModule: mediaModuleFacadeSymbol,
    clock: clockSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
