import type { z } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';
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
    const reactionRes = await this.#createReactionService.handle(
      id as NoteID,
      accountID,
      emoji,
    );

    if (Result.isErr(reactionRes)) {
      return reactionRes;
    }

    const note = Result.unwrap(reactionRes);

    const attachmentsRes = await this.#fetchNoteService.fetchNoteAttachments(
      note.getID(),
    );

    if (Result.isErr(attachmentsRes)) {
      return attachmentsRes;
    }
    const attachments = Result.unwrap(attachmentsRes);

    return Result.ok({
      id: note.getID(),
      content: note.getContent(),
      visibility: note.getVisibility(),
      contents_warning_comment: note.getCwComment(),
      author_id: note.getAuthorID(),
      attachment_files: attachments.map((v) => ({
        id: v.getId(),
        name: v.getName(),
        mime: v.getMime(),
        url: Option.unwrapOr('')(v.getUrl()),
        hash: v.getHash(),
        author_id: v.getAuthorId(),
        nsfw: v.isNsfw(),
        thumbnail: Option.unwrapOr('')(v.getThumbnailUrl()),
      })),
      created_at: note.getCreatedAt().toUTCString(),
    });
  }

  async delete(
    accountID: AccountID,
    { id }: z.infer<typeof NoteIDParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    return this.#deleteReactionService.handle(id as NoteID, accountID);
  }
}
