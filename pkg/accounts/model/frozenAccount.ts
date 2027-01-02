import { Result } from '@mikuroxina/mini-fn';
import type { AccountID, AccountName, AccountRole } from './account.ts';
import {
  type AccountAdminFrozenEvent,
  accountEventFactory,
} from './event/accountEvents.ts';

export interface CreateFrozenAccountArgs {
  id: AccountID;
  name: AccountName;
  mail: string;
  passphraseHash?: string;
  role: AccountRole;
  frozenAt: Date;
}

/** What remains of an account after it is frozen. */
export class FrozenAccount {
  private constructor(arg: CreateFrozenAccountArgs) {
    this.#id = arg.id;
    this.#name = arg.name;
    this.#mail = arg.mail;
    this.#passphraseHash = arg.passphraseHash;
    this.#role = arg.role;
    this.#frozenAt = arg.frozenAt;
  }

  #events: AccountAdminFrozenEvent[] = [];
  pullEvents(): AccountAdminFrozenEvent[] {
    return this.#events.splice(0);
  }

  readonly #id: AccountID;
  getID(): AccountID {
    return this.#id;
  }

  readonly #name: AccountName;
  getName(): AccountName {
    return this.#name;
  }

  readonly #mail: string;
  getMail(): string {
    return this.#mail;
  }

  readonly #passphraseHash?: string;
  getPassphraseHash(): string | undefined {
    return this.#passphraseHash;
  }

  readonly #role: AccountRole;
  getRole(): AccountRole {
    return this.#role;
  }

  readonly #frozenAt: Date;
  getFrozenAt(): Date {
    return this.#frozenAt;
  }

  static new(arg: CreateFrozenAccountArgs, actor: AccountID): FrozenAccount {
    const account = new FrozenAccount(arg);
    account.#events.push(
      Result.unwrap(
        accountEventFactory.adminFrozen({
          target: arg.id,
          actor,
          occurredAt: arg.frozenAt,
        }),
      ),
    );
    return account;
  }

  static reconstruct(arg: CreateFrozenAccountArgs): FrozenAccount {
    return new FrozenAccount(arg);
  }
}
