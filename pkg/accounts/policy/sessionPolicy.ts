import { Result } from '@mikuroxina/mini-fn';

import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';

export class SessionAction extends PolicyAction<'Accounts'> {
  static readonly revoke = new SessionAction('Session', 'revoke');
  static readonly revokeAll = new SessionAction('Session', 'revokeAll');

  private constructor(modelName: string, actionName: string) {
    super('Accounts', modelName, actionName);
  }
}

/**
 * The resource is the owner of the sessions to revoke.
 * Sessions are namespaced by account, so only the owner may revoke them.
 */
export const SessionPolicy: Policy<
  Principal<AccountID>,
  SessionAction,
  AccountID
> = {
  authorize: (principal, action, resource) => {
    if (principal.kind === 'account' && principal.accountId === resource) {
      return Result.ok(undefined);
    }
    return Result.err(
      new AccountInsufficientPermissionError(
        'Only the owner can revoke sessions',
        { cause: { action: action.toString(), resource } },
      ),
    );
  },
};
