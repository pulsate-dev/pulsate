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

export class RemoveListMemberService {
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
   * @description Remove member from list.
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
              ListAction.removeMember,
              list,
              context,
            ),
          ),
        ),
      )
      .runWith(() =>
        monad.map(() => [])(
          this.#listRepository.removeListMember(listID, accountID),
        ),
      )
      .runWith(({ list }) =>
        monad.map(() => [])(
          Promise.resolve(list.removeMember(accountID, list.getOwnerId())),
        ),
      )
      .runWith(({ list }) =>
        monad.map(() => [])(
          this.#eventPublisher.publishMany(list.pullEvents()),
        ),
      )
      .finish(() => undefined);
  }
}
export const removeListMemberSymbol =
  Ether.newEtherSymbol<RemoveListMemberService>();
export const removeListMember = Ether.newEther(
  removeListMemberSymbol,
  ({ listRepository, accountModule, eventPublisher }) =>
    new RemoveListMemberService(listRepository, accountModule, eventPublisher),
  {
    listRepository: listRepoSymbol,
    accountModule: accountModuleFacadeSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
