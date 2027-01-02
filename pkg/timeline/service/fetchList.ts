import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { List, ListID } from '../model/list.ts';
import { type ListRepository, listRepoSymbol } from '../model/repository.ts';
import { ListAction, ListPolicy } from '../policy/listPolicy.ts';

export class FetchListService {
  readonly #listRepository: ListRepository;
  constructor(listRepository: ListRepository) {
    this.#listRepository = listRepository;
  }

  async handle(
    principal: Principal<AccountID>,
    id: ListID,
  ): Promise<Result.Result<Error, List>> {
    const list = await this.#listRepository.fetchList(id);
    if (Result.isErr(list)) {
      return list;
    }

    const authorized = ListPolicy.authorize(
      principal,
      ListAction.read,
      Result.unwrap(list),
      { actor: Option.none() },
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    return list;
  }
}
export const fetchListSymbol = Ether.newEtherSymbol<FetchListService>();
export const fetchList = Ether.newEther(
  fetchListSymbol,
  ({ listRepository }) => new FetchListService(listRepository),
  {
    listRepository: listRepoSymbol,
  },
);
