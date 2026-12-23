import type { Result } from '@mikuroxina/mini-fn';

import type { Account } from '../../accounts/model/account.ts';
import type { NoteInsufficientPermissionError } from '../model/errors.ts';
import {
  NoteCreateAction,
  NoteCreationPolicy,
} from '../policy/noteCreationPolicy.ts';

export const authorizeNoteCreation = (
  author: Account,
): Result.Result<NoteInsufficientPermissionError, void> =>
  NoteCreationPolicy.authorize(
    { kind: 'account', accountId: author.getID() },
    NoteCreateAction.create,
    author.getID(),
    {
      isAuthorFrozen: author.isFrozen(),
      isAuthorActivated: author.isActivated(),
    },
  );
