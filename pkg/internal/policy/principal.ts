import { Option } from '@mikuroxina/mini-fn';

/** Construct account principals only from authenticated server data. */
export type Principal<AccountID> =
  | Readonly<{ kind: 'account'; accountId: AccountID }>
  | Readonly<{ kind: 'anonymous' }>;

/** For optional-auth endpoints: a missing account ID means an anonymous request. */
export const principalFromAccountID = <AccountID>(
  accountID: Option.Option<AccountID>,
): Principal<AccountID> =>
  Option.mapOr<Principal<AccountID>>({ kind: 'anonymous' })(
    (accountId: AccountID) => ({ kind: 'account', accountId }),
  )(accountID);
