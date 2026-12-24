import { Ether, type Option, type Result } from '@mikuroxina/mini-fn';
import type { Medium, MediumID } from '../../drive/model/medium.ts';
import type { Account, AccountID } from './account.ts';
import type { AccountFollow } from './follow.ts';
import type { FrozenAccount } from './frozenAccount.ts';
import type { InactiveAccount } from './inactiveAccount.ts';
import type { Session, SessionID } from './session.ts';
import type { VerifyToken } from './verifyToken.ts';

export interface AccountRepository {
  create(account: Account): Promise<Result.Result<Error, void>>;
  findByName(name: string): Promise<Option.Option<Account>>;
  findByID(id: AccountID): Promise<Option.Option<Account>>;
  findManyByID(
    id: readonly AccountID[],
  ): Promise<Result.Result<Error, Account[]>>;
  findByMail(mail: string): Promise<Option.Option<Account>>;
  edit(account: Account): Promise<Result.Result<Error, void>>;
}
export const accountRepoSymbol = Ether.newEtherSymbol<AccountRepository>();

export interface InactiveAccountRepository {
  create(account: InactiveAccount): Promise<Result.Result<Error, void>>;
  findByName(name: string): Promise<Option.Option<InactiveAccount>>;
  findByMail(mail: string): Promise<Option.Option<InactiveAccount>>;
  delete(id: AccountID): Promise<Result.Result<Error, void>>;
}
export const inactiveAccountRepoSymbol =
  Ether.newEtherSymbol<InactiveAccountRepository>();

export interface FrozenAccountRepository {
  /**
   * Moves the account here and deletes everything related to it, all or nothing.
   * Posts of other accounts are deleted only when nothing of them would be left.
   */
  create(account: FrozenAccount): Promise<Result.Result<Error, void>>;
  findByID(id: AccountID): Promise<Option.Option<FrozenAccount>>;
  findByName(name: string): Promise<Option.Option<FrozenAccount>>;
  findByMail(mail: string): Promise<Option.Option<FrozenAccount>>;
}
export const frozenAccountRepoSymbol =
  Ether.newEtherSymbol<FrozenAccountRepository>();

export interface AccountVerifyTokenRepository {
  /**
   * Store a token, replacing any existing token and expiration for the account.
   */
  create(
    accountID: AccountID,
    token: string,
    expire: Date,
  ): Promise<Result.Result<Error, void>>;
  findByID(id: AccountID): Promise<Option.Option<VerifyToken>>;

  /**
   * Delete a token by account ID.\
   * NOTE: If the account ID does not exist, it will return error.
   * @param id
   */
  delete(id: AccountID): Promise<Result.Result<Error, void>>;
}
export const verifyTokenRepoSymbol =
  Ether.newEtherSymbol<AccountVerifyTokenRepository>();

/**
 * Number of followers and followers of the account
 */
export interface AccountFollowCount {
  followers: number;
  following: number;
}
export interface AccountFollowRepository {
  follow(follow: AccountFollow): Promise<Result.Result<Error, void>>;
  unfollow(follow: AccountFollow): Promise<Result.Result<Error, void>>;
  fetchAllFollowers(
    accountID: AccountID,
  ): Promise<Result.Result<Error, AccountFollow[]>>;
  fetchAllFollowing(
    accountID: AccountID,
  ): Promise<Result.Result<Error, AccountFollow[]>>;
  fetchOrderedFollowers(
    accountID: AccountID,
    limit: number,
  ): Promise<Result.Result<Error, AccountFollow[]>>;
  fetchOrderedFollowing(
    accountID: AccountID,
    limit: number,
  ): Promise<Result.Result<Error, AccountFollow[]>>;
  followCount(
    accountID: AccountID,
  ): Promise<Result.Result<Error, AccountFollowCount>>;
  /** @returns {Promise<Result.Result<Error, Map<AccountID, AccountFollowCount>>>} The result has an entry for every given ID, including accounts without follows. */
  followCounts(
    accountIDs: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, AccountFollowCount>>>;
}
export const followRepoSymbol = Ether.newEtherSymbol<AccountFollowRepository>();

export interface AccountAvatarRepository {
  /**
   * Set an avatar image to account, replacing the existing one.
   * @param accountID
   * @param mediumID
   */
  create(
    accountID: AccountID,
    mediumID: MediumID,
  ): Promise<Result.Result<Error, void>>;
  findByID(accountID: AccountID): Promise<Result.Result<Error, Medium>>;
  /** @returns {Promise<Result.Result<Error, Map<AccountID, Medium>>>} IDs of accounts without an image have no entry. */
  findByIDs(
    accountIDs: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, Medium>>>;
  delete(accountID: AccountID): Promise<Result.Result<Error, void>>;
}
export const accountAvatarRepoSymbol =
  Ether.newEtherSymbol<AccountAvatarRepository>();

export interface AccountHeaderRepository {
  /**
   * Set a header image to account, replacing the existing one.
   * @param accountID
   * @param mediumID
   */
  create(
    accountID: AccountID,
    mediumID: MediumID,
  ): Promise<Result.Result<Error, void>>;
  findByID(accountID: AccountID): Promise<Result.Result<Error, Medium>>;
  /** @returns {Promise<Result.Result<Error, Map<AccountID, Medium>>>} IDs of accounts without an image have no entry. */
  findByIDs(
    accountIDs: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, Medium>>>;
  delete(accountID: AccountID): Promise<Result.Result<Error, void>>;
}
export const accountHeaderRepoSymbol =
  Ether.newEtherSymbol<AccountHeaderRepository>();

export interface SessionRepository {
  create(
    session: Session,
    initialRevokedThrough: SessionID,
  ): Promise<Result.Result<Error, void>>;
  verify(
    accountID: AccountID,
    sessionID: SessionID,
  ): Promise<Result.Result<Error, void>>;
  revokeSingleSession(
    accountID: AccountID,
    currentSessionID: SessionID,
    targetSessionID: SessionID,
  ): Promise<Result.Result<Error, void>>;
  revokeAccountAllSessions(
    accountID: AccountID,
    currentSessionID: SessionID,
    revokedThrough: SessionID,
  ): Promise<Result.Result<Error, void>>;
  /** Revoke sessions on behalf of someone other than the owner, who has no current session to present. */
  forceRevokeAccountAllSessions(
    accountID: AccountID,
    revokedThrough: SessionID,
  ): Promise<Result.Result<Error, void>>;
}
export const sessionRepoSymbol = Ether.newEtherSymbol<SessionRepository>();
