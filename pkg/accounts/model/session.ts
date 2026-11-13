import { Result } from '@mikuroxina/mini-fn';

import type { ID } from '../../internal/id/type.ts';
import type { AccountID } from './account.ts';
import { AccountSessionInvalidError } from './session.errors.ts';

export type SessionID = ID<Session>;

export class Session {
  readonly #id: SessionID;
  readonly #accountID: AccountID;
  readonly #expiresAt: number;

  private constructor(id: SessionID, accountID: AccountID, expiresAt: number) {
    this.#id = id;
    this.#accountID = accountID;
    this.#expiresAt = expiresAt;
  }

  static new(
    id: SessionID,
    accountID: AccountID,
    expiresAt: Date,
    now: Date,
  ): Result.Result<Error, Session> {
    if (
      !Number.isFinite(now.getTime()) ||
      !Number.isFinite(expiresAt.getTime()) ||
      expiresAt.getTime() <= now.getTime()
    ) {
      return Result.err(
        new AccountSessionInvalidError('Invalid session expiration'),
      );
    }
    return Result.ok(new Session(id, accountID, expiresAt.getTime()));
  }

  getID(): SessionID {
    return this.#id;
  }

  getAccountID(): AccountID {
    return this.#accountID;
  }

  getExpiresAt(): Date {
    return new Date(this.#expiresAt);
  }

  isExpired(now: Date): boolean {
    return this.#expiresAt <= now.getTime();
  }
}
