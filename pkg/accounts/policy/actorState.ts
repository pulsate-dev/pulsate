import { Option, Result } from '@mikuroxina/mini-fn';

import type { Principal } from '../../internal/policy/principal.ts';
import type { Account, AccountID, AccountRole } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';

/**
 * The server-side state of the account behind a principal.
 * Fetched by the service because a principal only carries the ID.
 */
export type ActorState = Readonly<{
  id: AccountID;
  role: AccountRole;
  isFrozen: boolean;
  isActivated: boolean;
}>;

/**
 * The actor is none for an anonymous principal, which has no account to fetch.
 */
export type ActorContext = {
  actor: Option.Option<ActorState>;
};

export const actorStateOf = (account: Account): ActorState => ({
  id: account.getID(),
  role: account.getRole(),
  isFrozen: account.isFrozen(),
  isActivated: account.isActivated(),
});

export const actorContextOf = (
  actor: Option.Option<Account>,
): ActorContext => ({
  actor: Option.map(actorStateOf)(actor),
});

const deny = (message: string, cause: unknown) =>
  Result.err(new AccountInsufficientPermissionError(message, { cause }));

/**
 * Requires an authenticated principal whose server-side state was loaded for the same account.
 */
export const requireActor = (
  principal: Principal<AccountID>,
  actor: Option.Option<ActorState>,
  cause: unknown,
): Result.Result<AccountInsufficientPermissionError, ActorState> => {
  if (principal.kind !== 'account') {
    return deny('Anonymous principal cannot perform this action', cause);
  }
  const state = Option.unwrapOr<ActorState | null>(null)(actor);
  if (state === null) {
    return deny('Actor state is required to perform this action', cause);
  }
  // NOTE: A mismatch means the service loaded the wrong account as the actor, so its state must not be trusted.
  if (principal.accountId !== state.id) {
    return deny('Principal does not match the actor', cause);
  }
  return Result.ok(state);
};

/**
 * For actions that change data: a frozen or not activated account must not perform them.
 */
export const requireActiveActor = (
  principal: Principal<AccountID>,
  actor: Option.Option<ActorState>,
  cause: unknown,
): Result.Result<AccountInsufficientPermissionError, ActorState> => {
  const state = requireActor(principal, actor, cause);
  if (Result.isErr(state)) {
    return state;
  }
  const { isFrozen, isActivated } = Result.unwrap(state);
  if (isFrozen || !isActivated) {
    return deny(
      'Frozen or not activated account cannot perform this action',
      cause,
    );
  }
  return state;
};
