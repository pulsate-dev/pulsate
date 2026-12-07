import type { z } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../../accounts/model/account.ts';
import type { MediumID } from '../../../drive/model/medium.ts';
import type { AccountModuleFacade } from '../../../intermodule/account.ts';
import type { Principal } from '../../../internal/policy/principal.ts';
import type { NoteID, NoteVisibility } from '../../model/note.ts';
import type { CreateService } from '../../service/create.ts';
import type { FetchService } from '../../service/fetch.ts';
import type { RenoteService } from '../../service/renote.ts';
import type {
  CreateNoteRequestSchema,
  CreateNoteResponseSchema,
  GetNoteResponseSchema,
  NoteIDParamsSchema,
  RenoteRequestSchema,
  RenoteResponseSchema,
} from '../validator/schema.ts';

export class NoteController {
  readonly #createService: CreateService;
  readonly #fetchService: FetchService;
  readonly #renoteService: RenoteService;
  readonly #accountModule: AccountModuleFacade;
  constructor(
    createService: CreateService,
    fetchService: FetchService,
    renoteService: RenoteService,
    accountModule: AccountModuleFacade,
  ) {
    this.#createService = createService;
    this.#fetchService = fetchService;
    this.#renoteService = renoteService;
    this.#accountModule = accountModule;
  }

  async createNote(
    authorID: AccountID,
    body: z.infer<typeof CreateNoteRequestSchema>,
  ): Promise<Result.Result<Error, z.infer<typeof CreateNoteResponseSchema>>> {
    const noteRes = await this.#createService.handle(
      body.content,
      body.contents_warning_comment,
      authorID,
      body.attachment_file_ids as MediumID[],
      body.visibility as NoteVisibility,
    );
    if (Result.isErr(noteRes)) {
      return noteRes;
    }

    const note = Result.unwrap(noteRes);
    const attachmentsRes = await this.#fetchService.fetchNoteAttachments(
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
      created_at: note.getCreatedAt().toUTCString(),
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
    });
  }

  async getNoteByID(
    principal: Principal<AccountID>,
    { id }: z.infer<typeof NoteIDParamsSchema>,
  ): Promise<Result.Result<Error, z.infer<typeof GetNoteResponseSchema>>> {
    const scopeRes = await this.#fetchService.authorizeNoteRead(
      id as NoteID,
      principal,
    );
    if (Result.isErr(scopeRes)) {
      return scopeRes;
    }
    const scope = Result.unwrap(scopeRes);

    const noteRes = await this.#fetchService.scopedFetchNote(scope);
    if (Result.isErr(noteRes)) {
      return noteRes;
    }
    const note = Result.unwrap(noteRes);

    const authorRes = await this.#accountModule.fetchAccount(
      note.getAuthorID(),
    );
    if (Result.isErr(authorRes)) {
      return authorRes;
    }
    const author = Result.unwrap(authorRes);

    const attachmentsRes =
      await this.#fetchService.scopedFetchNoteAttachments(scope);
    if (Result.isErr(attachmentsRes)) {
      return attachmentsRes;
    }
    const attachments = Result.unwrap(attachmentsRes);

    const reactionsRes =
      await this.#fetchService.scopedFetchNoteReactions(scope);
    if (Result.isErr(reactionsRes)) {
      return reactionsRes;
    }
    const reactions = Result.unwrap(reactionsRes);

    const isRenotedRes =
      await this.#fetchService.scopedFetchRenoteStatus(scope);
    if (Result.isErr(isRenotedRes)) {
      return isRenotedRes;
    }
    const isRenoted = Result.unwrap(isRenotedRes);

    return Result.ok({
      id: note.getID(),
      content: note.getContent(),
      contents_warning_comment: note.getCwComment(),
      visibility: note.getVisibility(),
      created_at: note.getCreatedAt().toUTCString(),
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
      reactions: reactions.map((v) => {
        return {
          emoji: v.getEmoji(),
          reacted_by: v.getAccountID(),
        };
      }),
      // NOTE: Only public profile fields are listed explicitly to avoid leaking private account data.
      author: {
        id: author.getID(),
        name: author.getName(),
        display_name: author.getNickname(),
        bio: author.getBio(),
        // ToDo: fill avatar, header
        avatar: '',
        header: '',
        followed_count: 0,
        following_count: 0,
      },
      renoted: isRenoted,
    });
  }

  async renote(
    authorID: AccountID,
    { id }: z.infer<typeof NoteIDParamsSchema>,
    body: z.infer<typeof RenoteRequestSchema>,
  ): Promise<Result.Result<Error, z.infer<typeof RenoteResponseSchema>>> {
    const renoteRes = await this.#renoteService.handle(
      id as NoteID,
      body.content,
      body.contents_warning_comment,
      authorID,
      body.attachment_file_ids as MediumID[],
      body.visibility as NoteVisibility,
    );
    if (Result.isErr(renoteRes)) {
      return renoteRes;
    }
    const renote = Result.unwrap(renoteRes);

    const attachmentsRes = await this.#fetchService.fetchNoteAttachments(
      renote.getID(),
    );
    if (Result.isErr(attachmentsRes)) {
      return attachmentsRes;
    }
    const attachments = Result.unwrap(attachmentsRes);

    return Result.ok({
      id: renote.getID(),
      content: renote.getContent(),
      visibility: renote.getVisibility(),
      contents_warning_comment: renote.getCwComment(),
      original_note_id: Option.unwrap(renote.getOriginalNoteID()),
      author_id: renote.getAuthorID(),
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
      created_at: renote.getCreatedAt().toUTCString(),
    });
  }
}
