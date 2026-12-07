import type { z } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../../accounts/model/account.ts';
import type { NoteID } from '../../model/note.ts';
import type { CreateBookmarkService } from '../../service/createBookmark.ts';
import type { DeleteBookmarkService } from '../../service/deleteBookmark.ts';
import type { FetchService } from '../../service/fetch.ts';
import type {
  CreateBookmarkResponseSchema,
  NoteIDParamsSchema,
} from '../validator/schema.ts';

export class BookmarkController {
  readonly #createBookmarkService: CreateBookmarkService;
  readonly #deleteBookmarkService: DeleteBookmarkService;
  readonly #fetchNoteService: FetchService;
  constructor(
    createBookmarkService: CreateBookmarkService,
    deleteBookmarkService: DeleteBookmarkService,
    fetchNoteService: FetchService,
  ) {
    this.#createBookmarkService = createBookmarkService;
    this.#deleteBookmarkService = deleteBookmarkService;
    this.#fetchNoteService = fetchNoteService;
  }

  async createBookmark(
    accountID: AccountID,
    { id }: z.infer<typeof NoteIDParamsSchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof CreateBookmarkResponseSchema>>
  > {
    const bookmarkRes = await this.#createBookmarkService.handle(
      id as NoteID,
      accountID,
    );
    if (Result.isErr(bookmarkRes)) {
      return bookmarkRes;
    }
    const bookmark = Result.unwrap(bookmarkRes);

    const attachmetsRes = await this.#fetchNoteService.fetchNoteAttachments(
      bookmark.getID(),
    );
    if (Result.isErr(attachmetsRes)) {
      return attachmetsRes;
    }
    const attachments = Result.unwrap(attachmetsRes);

    return Result.ok({
      id: bookmark.getID(),
      content: bookmark.getContent(),
      visibility: bookmark.getVisibility(),
      contents_warning_comment: bookmark.getCwComment(),
      author_id: bookmark.getAuthorID(),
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
      created_at: bookmark.getCreatedAt().toUTCString(),
    });
  }

  async deleteBookmark(
    accountID: AccountID,
    { id }: z.infer<typeof NoteIDParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const res = await this.#deleteBookmarkService.handle(
      id as NoteID,
      accountID,
    );

    return Result.map(() => undefined)(res);
  }
}
