import { Cat, Ether, Promise, Result } from '@mikuroxina/mini-fn';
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
import { ListNotFoundError } from '../model/errors.ts';
import type { ListID } from '../model/list.ts';
import { type ListRepository, listRepoSymbol } from '../model/repository.ts';
import { ListAction, ListPolicy } from '../policy/listPolicy.ts';
import { fetchListContext } from './fetchListContext.ts';

export class AppendListMemberService {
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

  /**
   * @description Append member to list.
   * NOTE: If account is already a member, returns error.
   * NOTE: If list member count exceeds limit(250, static), returns error.
   * @param principal
   * @param listID
   * @param accountID
   */
  async handle(
    principal: Principal<AccountID>,
    listID: ListID,
    accountID: AccountID,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'list',
        this.#listRepository
          .fetchList(listID)
          .then(
            Result.mapErr(
              (e) => new ListNotFoundError('List not found', { cause: e }),
            ),
          ),
      )
      .addMWith('context', () =>
        fetchListContext(this.#accountModule, principal),
      )
      .runWith(({ list, context }) =>
        monad.map(() => [])(
          Promise.resolve(
            ListPolicy.authorize(
              principal,
              ListAction.appendMember,
              list,
              context,
            ),
          ),
        ),
      )
      .runWith(({ list }) =>
        monad.map(() => [])(
          Promise.resolve(list.addMember(accountID, list.getOwnerId())),
        ),
      )
      .runWith(({ list }) =>
        monad.map(() => [])(this.#listRepository.appendListMember(list)),
      )
      .runWith(({ list }) =>
        monad.map(() => [])(
          this.#eventPublisher.publishMany(list.pullEvents()),
        ),
      )
      .finish(() => undefined);
  }
}
export const appendListMemberSymbol =
  Ether.newEtherSymbol<AppendListMemberService>();
export const appendListMember = Ether.newEther(
  appendListMemberSymbol,
  ({ listRepository, accountModule, eventPublisher }) =>
    new AppendListMemberService(listRepository, accountModule, eventPublisher),
  {
    listRepository: listRepoSymbol,
    accountModule: accountModuleFacadeSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
