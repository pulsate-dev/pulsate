import { Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import type { MediumID } from '../../drive/model/medium.ts';
import type { MediaModuleFacade } from '../../intermodule/media.ts';
import { NoteAttachmentNotFoundError } from '../model/errors.ts';

export const verifyAttachmentOwnership = async (
  mediaModule: MediaModuleFacade,
  authorID: AccountID,
  mediumIDs: readonly MediumID[],
): Promise<Result.Result<Error, void>> => {
  const media = Result.collect(
    await Promise.all(mediumIDs.map((id) => mediaModule.fetchMedia(id))),
  );
  // Media of others are reported as missing so as not to reveal their existence.
  if (
    Result.isErr(media) ||
    Result.unwrap(media).some((medium) => medium.getAuthorId() !== authorID)
  ) {
    return Result.err(
      new NoteAttachmentNotFoundError('Attachment not found', { cause: null }),
    );
  }
  return Result.ok(undefined);
};
