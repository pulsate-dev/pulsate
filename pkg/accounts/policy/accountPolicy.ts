import { Option, Result } from '@mikuroxina/mini-fn';

import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';

export class AccountAction extends PolicyAction<'Account'> {
  static readonly edit = new AccountAction('Account', 'edit');

  private constructor(modelName: string, actionName: string) {
    super('Account', modelName, actionName);
  }
}

/**
 * The server-side state of the account behind the principal.
 * Fetched by the service because a principal only carries the ID.
 * It is none for an anonymous principal, which has no account to fetch.
 */
type ActorState = Readonly<{
  id: AccountID;
  isFrozen: boolean;
  isActivated: boolean;
}>;

export type AccountEditContext = {
  actor: Option.Option<ActorState>;
};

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
  AccountEditContext
> = {
  authorize: (principal, action, resource, context) => {
    const deny = (message: string) =>
      Result.err(
        new AccountInsufficientPermissionError(message, {
          cause: { action: action.toString(), resource },
        }),
      );

    if (principal.kind !== 'account') {
      return deny('Anonymous principal cannot edit accounts');
    }
    const actor = Option.unwrapOr<ActorState | null>(null)(context.actor);
    if (actor === null) {
      return deny('Actor state is required to edit accounts');
    }
    // NOTE: A mismatch means the service loaded the wrong account as the actor, so its state must not be trusted.
    if (principal.accountId !== actor.id) {
      return deny('Principal does not match the actor');
    }
    if (actor.isFrozen || !actor.isActivated) {
      return deny('Frozen or not activated account cannot edit accounts');
    }
    if (principal.accountId !== resource) {
      return deny('Cannot edit other account');
    }

    return Result.ok(undefined);
  },
};
