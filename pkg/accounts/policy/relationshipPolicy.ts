import { Result } from '@mikuroxina/mini-fn';

import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID } from '../model/account.ts';
import type { AccountInsufficientPermissionError } from '../model/errors.ts';
import { type ActorContext, requireActor } from './actorState.ts';

export class RelationshipAction extends PolicyAction<'Relationship'> {
  static readonly read = new RelationshipAction('Relationship', 'read');

  private constructor(modelName: string, actionName: string) {
    super('Relationship', modelName, actionName);
  }
}

/**
 * The resource is the ID of the account whose relationship with the principal is read.
 * Frozen or not activated accounts may read, since the action changes no data.
 */
export const RelationshipPolicy: Policy<
  Principal<AccountID>,
  RelationshipAction,
  AccountID,
  void,
  AccountInsufficientPermissionError,
  ActorContext
> = {
  authorize: (principal, action, resource, context) => {
    const actor = requireActor(principal, context.actor, {
      action: action.toString(),
      resource,
    });
    if (Result.isErr(actor)) {
      return actor;
    }

    return Result.ok(undefined);
  },
};
