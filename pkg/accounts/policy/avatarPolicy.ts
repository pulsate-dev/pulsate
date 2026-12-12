import { Option, Result } from '@mikuroxina/mini-fn';

import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { type ActorContext, requireActiveActor } from './actorState.ts';

export class AvatarAction extends PolicyAction<'Avatar'> {
  static readonly set = new AvatarAction('Avatar', 'set');
  static readonly unset = new AvatarAction('Avatar', 'unset');

  private constructor(modelName: string, actionName: string) {
    super('Avatar', modelName, actionName);
  }
}

export type AvatarContext = ActorContext & {
  /** Required by `set`: the author of the medium to be used. */
  mediumAuthorID: Option.Option<AccountID>;
};

/**
 * The resource is the ID of the account whose avatar is changed.
 */
export const AvatarPolicy: Policy<
  Principal<AccountID>,
  AvatarAction,
  AccountID,
  void,
  AccountInsufficientPermissionError,
  AvatarContext
> = {
  authorize: (principal, action, resource, context) => {
    const cause = { action: action.toString(), resource };
    const deny = (message: string) =>
      Result.err(new AccountInsufficientPermissionError(message, { cause }));

    const actor = requireActiveActor(principal, context.actor, cause);
    if (Result.isErr(actor)) {
      return actor;
    }
    const { id } = Result.unwrap(actor);

    if (id !== resource) {
      return deny('Actor must be same as target');
    }
    if (action.equals(AvatarAction.set)) {
      const authorID = Option.unwrapOr<AccountID | null>(null)(
        context.mediumAuthorID,
      );
      if (authorID !== id) {
        return deny('Media author must be actor');
      }
    }

    return Result.ok(undefined);
  },
};
