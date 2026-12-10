import { Result } from '@mikuroxina/mini-fn';

import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID, AccountRole } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { type ActorContext, requireActiveActor } from './actorState.ts';

export class AccountModerationAction extends PolicyAction<'AccountModeration'> {
  static readonly freeze = new AccountModerationAction('Account', 'freeze');
  static readonly unfreeze = new AccountModerationAction('Account', 'unfreeze');
  static readonly silence = new AccountModerationAction('Account', 'silence');
  static readonly unsilence = new AccountModerationAction(
    'Account',
    'unsilence',
  );

  private constructor(modelName: string, actionName: string) {
    super('AccountModeration', modelName, actionName);
  }
}

export type AccountModerationContext = ActorContext & {
  target: Readonly<{ role: AccountRole }>;
};

/**
 * The resource is the ID of the account to be moderated.
 * This is an ordinary permission rule of moderators, not a bypass of other policies.
 */
export const AccountModerationPolicy: Policy<
  Principal<AccountID>,
  AccountModerationAction,
  AccountID,
  void,
  AccountInsufficientPermissionError,
  AccountModerationContext
> = {
  authorize: (principal, action, resource, context) => {
    const cause = { action: action.toString(), resource };
    const deny = (message: string) =>
      Result.err(new AccountInsufficientPermissionError(message, { cause }));

    const actor = requireActiveActor(principal, context.actor, cause);
    if (Result.isErr(actor)) {
      return actor;
    }
    const { id, role } = Result.unwrap(actor);

    if (id === resource) {
      return deny('Cannot moderate own account');
    }
    if (role !== 'admin' && role !== 'moderator') {
      return deny('Only admin or moderator can moderate accounts');
    }
    if (role === 'moderator' && context.target.role !== 'normal') {
      return deny('Moderator can moderate only normal accounts');
    }

    return Result.ok(undefined);
  },
};
