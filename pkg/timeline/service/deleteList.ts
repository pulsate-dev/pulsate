import { Ether, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import {
  type AccountModuleFacade,
  accountModuleFacadeSymbol,
} from '../../intermodule/account.ts';
import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { ListID } from '../model/list.ts';
import { type ListRepository, listRepoSymbol } from '../model/repository.ts';
import { ListAction, ListPolicy } from '../policy/listPolicy.ts';
import { fetchListContext } from './fetchListContext.ts';

export class DeleteListService {
  readonly #listRepository: ListRepository;
  readonly #accountModule: AccountModuleFacade;
  readonly #eventPublisher: EventPublisher;
  constructor(
    listRepository: ListRepository,
    accountModule: AccountModuleFacade,
    eventPublisher: EventPublisher,
  ) {
    this.#listRepository = listRepository;
    this.#accountModule = accountModule;
    this.#eventPublisher = eventPublisher;
  }

  async handle(
    principal: Principal<AccountID>,
    listId: ListID,
  ): Promise<Result.Result<Error, void>> {
    const listRes = await this.#listRepository.fetchList(listId);
    if (Result.isErr(listRes)) {
      return listRes;
    }
    const list = Result.unwrap(listRes);

    const contextRes = await fetchListContext(this.#accountModule, principal);
    if (Result.isErr(contextRes)) {
      return contextRes;
    }

    const authorized = ListPolicy.authorize(
      principal,
      ListAction.delete,
      list,
      Result.unwrap(contextRes),
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    const res = await this.#listRepository.deleteById(listId);

    if (Result.isErr(res)) {
      return res;
    }

    list.deleted();
    await this.#eventPublisher.publishMany(list.pullEvents());

    return Result.ok(undefined);
  }
}
export const deleteListSymbol = Ether.newEtherSymbol<DeleteListService>();
export const deleteList = Ether.newEther(
  deleteListSymbol,
  ({ listRepository, accountModule, eventPublisher }) =>
    new DeleteListService(listRepository, accountModule, eventPublisher),
  {
    listRepository: listRepoSymbol,
    accountModule: accountModuleFacadeSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
