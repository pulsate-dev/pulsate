import { Cat, Ether, Promise, type Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import {
  type AccountModuleFacade,
  accountModuleFacadeSymbol,
} from '../../intermodule/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { List, ListID } from '../model/list.ts';
import { type ListRepository, listRepoSymbol } from '../model/repository.ts';
import { ListAction, ListPolicy } from '../policy/listPolicy.ts';
import { fetchListContext } from './fetchListContext.ts';

export class EditListService {
  readonly #listRepository: ListRepository;
  readonly #accountModule: AccountModuleFacade;
  constructor(
    listRepository: ListRepository,
    accountModule: AccountModuleFacade,
  ) {
    this.#listRepository = listRepository;
    this.#accountModule = accountModule;
  }

  async editTitle(
    principal: Principal<AccountID>,
    listId: ListID,
    title: string,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('list', this.#fetchEditableList(principal, listId))
      .runWith(({ list }) =>
        monad.map(() => [])(Promise.resolve(list.setTitle(title))),
      )
      .runWith(({ list }) =>
        monad.map(() => [])(this.#listRepository.edit(list)),
      )
      .finish(() => undefined);
  }

  async editPublicity(
    principal: Principal<AccountID>,
    listId: ListID,
    publicity: 'PUBLIC' | 'PRIVATE',
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('list', this.#fetchEditableList(principal, listId))
      .runWith(({ list }) =>
        monad.map(() => [])(
          Promise.resolve(
            publicity === 'PUBLIC' ? list.toPublic() : list.toPrivate(),
          ),
        ),
      )
      .runWith(({ list }) =>
        monad.map(() => [])(this.#listRepository.edit(list)),
      )
      .finish(() => undefined);
  }

  async #fetchEditableList(
    principal: Principal<AccountID>,
    listId: ListID,
  ): Promise<Result.Result<Error, List>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('list', this.#listRepository.fetchList(listId))
      .addMWith('context', () =>
        fetchListContext(this.#accountModule, principal),
      )
      .runWith(({ list, context }) =>
        monad.map(() => [])(
          Promise.resolve(
            ListPolicy.authorize(principal, ListAction.edit, list, context),
          ),
        ),
      )
      .finish(({ list }) => list);
  }
}

export const editListSymbol = Ether.newEtherSymbol<EditListService>();
export const editList = Ether.newEther(
  editListSymbol,
  ({ listRepository, accountModule }) =>
    new EditListService(listRepository, accountModule),
  {
    listRepository: listRepoSymbol,
    accountModule: accountModuleFacadeSymbol,
  },
);
