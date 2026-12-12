import { Result } from '@mikuroxina/mini-fn';

import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { type ActorContext, requireActiveActor } from './actorState.ts';

export class AccountAction extends PolicyAction<'Account'> {
  static readonly edit = new AccountAction('Account', 'edit');

  private constructor(modelName: string, actionName: string) {
    super('Account', modelName, actionName);
  }
}

/**
 * The resource is the ID of the account to be edited.
 * Admins and moderators are intentionally not allowed to edit other accounts.
 */
export const AccountPolicy: Policy<
  Principal<AccountID>,
  AccountAction,
  AccountID,
  void,
  AccountInsufficientPermissionError,
  ActorContext
> = {
  authorize: (principal, action, resource, context) => {
    const cause = { action: action.toString(), resource };
    const actor = requireActiveActor(principal, context.actor, cause);
    if (Result.isErr(actor)) {
      return actor;
    }
    if (Result.unwrap(actor).id !== resource) {
      return Result.err(
        new AccountInsufficientPermissionError('Cannot edit other account', {
          cause,
        }),
      );
    }

    return Result.ok(undefined);
  },
};
