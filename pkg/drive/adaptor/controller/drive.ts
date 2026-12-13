import type { z } from '@hono/zod-openapi';
import { Cat, Option, Promise, type Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../../accounts/model/account.ts';
import type { FetchMediaService } from '../../service/fetch.ts';
import type { GetDriveMediaResponseSchema } from '../validator/schema.ts';

export class DriveController {
  readonly #fetchService: FetchMediaService;
  constructor(fetchService: FetchMediaService) {
    this.#fetchService = fetchService;
  }

  async getMediaByAuthorId(
    authorId: AccountID,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetDriveMediaResponseSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'media',
        this.#fetchService.fetchMediaByAuthorID(
          { kind: 'account', accountId: authorId },
          authorId,
        ),
      )
      .finish(({ media }) =>
        media.map((medium) => ({
          id: medium.getId(),
          name: medium.getName(),
          author_id: medium.getAuthorId(),
          hash: medium.getHash(),
          mime: medium.getMime(),
          nsfw: medium.isNsfw(),
          url: Option.unwrapOr('')(medium.getUrl()),
          thumbnail: Option.unwrapOr('')(medium.getThumbnailUrl()),
        })),
      );
  }
}
