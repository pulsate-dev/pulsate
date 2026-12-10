import { Result } from '@mikuroxina/mini-fn';

import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID } from '../model/account.ts';
import type { AccountInsufficientPermissionError } from '../model/errors.ts';
import { type ActorContext, requireActiveActor } from './actorState.ts';

export class FollowAction extends PolicyAction<'Follow'> {
  static readonly follow = new FollowAction('Follow', 'follow');
  static readonly unfollow = new FollowAction('Follow', 'unfollow');

  private constructor(modelName: string, actionName: string) {
    super('Follow', modelName, actionName);
  }
}

/**
 * The resource is the ID of the account to be (un)followed.
 * The follower is always the principal itself, so it is not a separate input.
 */
export const FollowPolicy: Policy<
  Principal<AccountID>,
  FollowAction,
  AccountID,
  void,
  AccountInsufficientPermissionError,
  ActorContext
> = {
  authorize: (principal, action, resource, context) => {
    const actor = requireActiveActor(principal, context.actor, {
      action: action.toString(),
      resource,
    });
    if (Result.isErr(actor)) {
      return actor;
    }

    return Result.ok(undefined);
  },
};
