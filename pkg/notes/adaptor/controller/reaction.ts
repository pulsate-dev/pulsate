import type { z } from '@hono/zod-openapi';
import { Cat, Option, Promise, type Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../../accounts/model/account.ts';
import type { NoteID } from '../../model/note.ts';
import type { CreateReactionService } from '../../service/createReaction.ts';
import type { DeleteReactionService } from '../../service/deleteReaction.ts';
import type { FetchService } from '../../service/fetch.ts';
import type {
  CreateReactionRequestSchema,
  CreateReactionResponseSchema,
  NoteIDParamsSchema,
} from '../validator/schema.ts';

export class ReactionController {
  readonly #createReactionService: CreateReactionService;
  readonly #fetchNoteService: FetchService;
  readonly #deleteReactionService: DeleteReactionService;
  constructor(
    createReactionService: CreateReactionService,
    fetchNoteService: FetchService,
    deleteReactionService: DeleteReactionService,
  ) {
    this.#createReactionService = createReactionService;
    this.#fetchNoteService = fetchNoteService;
    this.#deleteReactionService = deleteReactionService;
  }

  async create(
    accountID: AccountID,
    { id }: z.infer<typeof NoteIDParamsSchema>,
    { emoji }: z.infer<typeof CreateReactionRequestSchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof CreateReactionResponseSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'note',
        this.#createReactionService.handle(id as NoteID, accountID, emoji),
      )
      .addMWith('attachments', ({ note }) =>
        this.#fetchNoteService.fetchNoteAttachments(note.getID()),
      )
      .finish(({ note, attachments }) => ({
        id: note.getID(),
        content: note.getContent(),
        visibility: note.getVisibility(),
        contents_warning_comment: note.getCwComment(),
        author_id: note.getAuthorID(),
        attachment_files: attachments.map((v) => {
          return {
            id: v.getId(),
            name: v.getName(),
            mime: v.getMime(),
            url: Option.unwrapOr('')(v.getUrl()),
            hash: v.getHash(),
            author_id: v.getAuthorId(),
            nsfw: v.isNsfw(),
            thumbnail: Option.unwrapOr('')(v.getThumbnailUrl()),
          };
        }),
        created_at: note.getCreatedAt().toUTCString(),
      }));
  }

  async delete(
    accountID: AccountID,
    { id }: z.infer<typeof NoteIDParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    return this.#deleteReactionService.handle(id as NoteID, accountID);
  }
}
