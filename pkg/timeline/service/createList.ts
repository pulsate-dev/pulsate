import { Cat, Ether, Promise, type Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import {
  type AccountModuleFacade,
  accountModuleFacadeSymbol,
} from '../../intermodule/account.ts';
import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import {
  type Clock,
  clockSymbol,
  type SnowflakeIDGenerator,
  snowflakeIDGeneratorSymbol,
} from '../../internal/id/mod.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import { List } from '../model/list.ts';
import { type ListRepository, listRepoSymbol } from '../model/repository.ts';
import { ListAction, ListPolicy } from '../policy/listPolicy.ts';
import { fetchListContext } from './fetchListContext.ts';

export class CreateListService {
  readonly #idGenerator: SnowflakeIDGenerator;
  readonly #listRepository: ListRepository;
  readonly #accountModule: AccountModuleFacade;
  readonly #clock: Clock;
  readonly #eventPublisher: EventPublisher;
  constructor(
    idGenerator: SnowflakeIDGenerator,
    listRepository: ListRepository,
    accountModule: AccountModuleFacade,
    clock: Clock,
    eventPublisher: EventPublisher,
  ) {
    this.#idGenerator = idGenerator;
    this.#listRepository = listRepository;
    this.#accountModule = accountModule;
    this.#clock = clock;
    this.#eventPublisher = eventPublisher;
  }

  async handle(
    principal: Principal<AccountID>,
    title: string,
    isPublic: boolean,
    ownerId: AccountID,
  ): Promise<Result.Result<Error, List>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('id', Promise.resolve(this.#idGenerator.generate<List>()))
      .addMWith('list', ({ id }) =>
        Promise.resolve(
          List.new(
            {
              id,
              title,
              publicity: isPublic ? 'PUBLIC' : 'PRIVATE',
              ownerId,
              memberIds: [] as const,
              createdAt: new Date(Number(this.#clock.now())),
            },
            ownerId,
          ),
        ),
      )
      .addMWith('context', () =>
        fetchListContext(this.#accountModule, principal),
      )
      .runWith(({ list, context }) =>
        monad.map(() => [])(
          Promise.resolve(
            ListPolicy.authorize(principal, ListAction.create, list, context),
          ),
        ),
      )
      .runWith(({ list }) =>
        monad.map(() => [])(this.#listRepository.create(list)),
      )
      .runWith(({ list }) =>
        monad.map(() => [])(
          this.#eventPublisher.publishMany(list.pullEvents()),
        ),
      )
      .finish(({ list }) => list);
  }
}

export const createListSymbol = Ether.newEtherSymbol<CreateListService>();
export const createList = Ether.newEther(
  createListSymbol,
  ({ idGenerator, listRepository, accountModule, clock, eventPublisher }) =>
    new CreateListService(
      idGenerator,
      listRepository,
      accountModule,
      clock,
      eventPublisher,
    ),
  {
    idGenerator: snowflakeIDGeneratorSymbol,
    listRepository: listRepoSymbol,
    accountModule: accountModuleFacadeSymbol,
    clock: clockSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
