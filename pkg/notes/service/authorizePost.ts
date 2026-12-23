import type { Result } from '@mikuroxina/mini-fn';

import type { Account } from '../../accounts/model/account.ts';
import type { NoteInsufficientPermissionError } from '../model/errors.ts';
import { NotePostAction, NotePostPolicy } from '../policy/notePostPolicy.ts';

export const authorizePost = (
  author: Account,
): Result.Result<NoteInsufficientPermissionError, void> =>
  NotePostPolicy.authorize(
    { kind: 'account', accountId: author.getID() },
    NotePostAction.create,
    author.getID(),
    {
      isAuthorFrozen: author.isFrozen(),
      isAuthorActivated: author.isActivated(),
    },
  );
