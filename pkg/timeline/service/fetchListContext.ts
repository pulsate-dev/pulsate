import { Option, Result } from '@mikuroxina/mini-fn';
import type { Account, AccountID } from '../../accounts/model/account.ts';
import type { AccountModuleFacade } from '../../intermodule/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { ListContext } from '../policy/listPolicy.ts';

/**
 * Loads the state of the account behind a principal so that ListPolicy can judge it.
 * An anonymous principal has no account, so it yields none and the policy decides what to do.
 */
export const fetchListContext = async (
  accountModule: AccountModuleFacade,
  principal: Principal<AccountID>,
): Promise<Result.Result<Error, ListContext>> => {
  if (principal.kind === 'anonymous') {
    return Result.ok({ actor: Option.none() });
  }

  const account = await accountModule.fetchAccount(principal.accountId);
  return Result.map((account: Account): ListContext => ({
    actor: Option.some({
      id: account.getID(),
      isFrozen: account.isFrozen(),
      isActivated: account.isActivated(),
    }),
  }))(account);
};
