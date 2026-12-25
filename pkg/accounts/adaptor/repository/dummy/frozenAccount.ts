import { Option, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../../model/account.ts';
import type { FrozenAccount } from '../../../model/frozenAccount.ts';
import type { FrozenAccountRepository } from '../../../model/repository.ts';

export class InMemoryFrozenAccountRepository implements FrozenAccountRepository {
  #data: Set<FrozenAccount>;

  constructor(accounts: FrozenAccount[] = []) {
    this.#data = new Set(accounts);
  }

  create(account: FrozenAccount): Promise<Result.Result<Error, void>> {
    this.#data.add(account);
    return Promise.resolve(Result.ok(undefined));
  }

  reset(): void {
    this.#data.clear();
  }

  findByID(id: AccountID): Promise<Option.Option<FrozenAccount>> {
    return this.#find((a) => a.getID() === id);
  }

  findByName(name: string): Promise<Option.Option<FrozenAccount>> {
    return this.#find((a) => a.getName() === name);
  }

  findByMail(mail: string): Promise<Option.Option<FrozenAccount>> {
    return this.#find((a) => a.getMail() === mail);
  }

  #find(
    predicate: (account: FrozenAccount) => boolean,
  ): Promise<Option.Option<FrozenAccount>> {
    const account = Array.from(this.#data).find(predicate);
    return Promise.resolve(account ? Option.some(account) : Option.none());
  }
}
