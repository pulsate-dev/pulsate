import { Ether, Option, Result } from '@mikuroxina/mini-fn';

import type { Account, AccountID } from '../model/account.ts';
import { AccountNotFoundError } from '../model/errors.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
} from '../model/repository.ts';

export class FetchService {
  #accountRepository: AccountRepository;

  constructor(accountRepository: AccountRepository) {
    this.#accountRepository = accountRepository;
  }

  async fetchAccount(name: string): Promise<Result.Result<Error, Account>> {
    const res = await this.#accountRepository.findByName(name);
    if (Option.isNone(res)) {
      return Result.err(
        new AccountNotFoundError('account not found', { cause: null }),
      );
    }

    return Result.ok(Option.unwrap(res));
  }

  async fetchAccountByID(
    id: AccountID,
  ): Promise<Result.Result<Error, Account>> {
    const res = await this.#accountRepository.findByID(id);
    return Option.okOr(
      new AccountNotFoundError('account not found', { cause: null }),
    )(res);
  }

  async fetchManyAccountsByID(
    id: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, Account>>> {
    return await this.#accountRepository.findManyByID(id);
  }
}

export const fetchSymbol = Ether.newEtherSymbol<FetchService>();
export const fetch = Ether.newEther(
  fetchSymbol,
  ({ accountRepository }) => new FetchService(accountRepository),
  { accountRepository: accountRepoSymbol },
);
