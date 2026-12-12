import { Option, Result } from '@mikuroxina/mini-fn';

import type { Principal } from '../../internal/policy/principal.ts';
import type { Account, AccountID } from '../model/account.ts';
import { AccountInternalError, AccountNotFoundError } from '../model/errors.ts';
import type { AccountRepository } from '../model/repository.ts';

/**
 * Loads the account behind a principal so that the policy can judge its state.
 * An anonymous principal has no account, so it yields none and the policy decides what to do.
 */
export const findActor = async (
  repository: AccountRepository,
  principal: Principal<AccountID>,
): Promise<Result.Result<Error, Option.Option<Account>>> => {
  if (principal.kind === 'anonymous') {
    return Result.ok(Option.none());
  }

  const account = await repository.findByID(principal.accountId);
  return Result.map(Option.some<Account>)(
    Option.okOr<Error>(
      new AccountNotFoundError('actor not found', { cause: null }),
    )(account),
  );
};

/**
 * Only for use after the policy has authorized the principal, which guarantees the actor exists.
 */
export const authorizedActor = (
  actor: Option.Option<Account>,
): Result.Result<Error, Account> =>
  Option.okOr<Error>(
    new AccountInternalError('actor is missing after authorization', {
      cause: null,
    }),
  )(actor);
