import { Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import { NoteInsufficientPermissionError } from '../model/errors.ts';

export class NoteCreateAction extends PolicyAction<'NoteCreation'> {
  static readonly create = new NoteCreateAction('Note', 'create');

  private constructor(modelName: string, actionName: string) {
    super('NoteCreation', modelName, actionName);
  }
}

/** Models of other modules are not embedded so that the policy depends only on IDs and flags. */
export type NoteCreationContext = {
  isAuthorFrozen: boolean;
  isAuthorActivated: boolean;
};

/**
 * Whether a note, renote or direct note may be posted. The resource is the ID of its author.
 * The visibility allowed to a silenced author is a rule of the note itself, see checkVisibilityForSilencedActor.
 */
export const NoteCreationPolicy: Policy<
  Principal<AccountID>,
  NoteCreateAction,
  AccountID,
  void,
  NoteInsufficientPermissionError,
  NoteCreationContext
> = {
  authorize: (principal, action, authorID, context) => {
    const deny = (message: string) =>
      Result.err(
        new NoteInsufficientPermissionError(message, {
          cause: { action: action.toString(), authorID },
        }),
      );

    if (principal.kind !== 'account' || principal.accountId !== authorID) {
      return deny('Cannot post as another account');
    }
    if (context.isAuthorFrozen || !context.isAuthorActivated) {
      return deny('Frozen or not activated account cannot post');
    }

    return Result.ok(undefined);
  },
};
