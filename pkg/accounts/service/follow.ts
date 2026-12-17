import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';

import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import { type Clock, clockSymbol } from '../../internal/id/mod.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID, AccountName } from '../model/account.ts';
import {
  AccountAlreadyFollowingError,
  AccountNotFoundError,
} from '../model/errors.ts';
import { AccountFollow } from '../model/follow.ts';
import {
  type AccountFollowRepository,
  type AccountRepository,
  accountRepoSymbol,
  followRepoSymbol,
} from '../model/repository.ts';
import { actorContextOf } from '../policy/actorState.ts';
import { FollowAction, FollowPolicy } from '../policy/followPolicy.ts';
import { authorizedActor, findActor } from './actorLookup.ts';

export class FollowService {
  readonly #followRepository: AccountFollowRepository;
  readonly #accountRepository: AccountRepository;
  readonly #clock: Clock;
  readonly #eventPublisher: EventPublisher;
  constructor(
    followRepository: AccountFollowRepository,
    accountRepository: AccountRepository,
    clock: Clock,
    eventPublisher: EventPublisher,
  ) {
    this.#followRepository = followRepository;
    this.#accountRepository = accountRepository;
    this.#clock = clock;
    this.#eventPublisher = eventPublisher;
  }

  async handle(
    principal: Principal<AccountID>,
    target: AccountName,
  ): Promise<Result.Result<Error, AccountFollow>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'targetAccount',
        this.#accountRepository
          .findByName(target)
          .then(
            Option.okOr(
              new AccountNotFoundError('account not found', { cause: null }),
            ),
          ),
      )
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ targetAccount, actor }) =>
        monad.map(() => [])(
          Promise.resolve(
            FollowPolicy.authorize(
              principal,
              FollowAction.follow,
              targetAccount.getID(),
              actorContextOf(actor),
            ),
          ),
        ),
      )
      .addMWith('fromAccount', ({ actor }) =>
        Promise.resolve(authorizedActor(actor)),
      )
      .addMWith('follow', ({ fromAccount, targetAccount }) =>
        Promise.resolve(
          AccountFollow.new({
            fromID: fromAccount.getID(),
            targetID: targetAccount.getID(),
            createdAt: new Date(Number(this.#clock.now())),
          }),
        ),
      )
      .addMWith('allFollows', ({ follow }) =>
        this.#followRepository.fetchAllFollowing(follow.getFromID()),
      )
      .when(
        ({ allFollows, follow }) =>
          allFollows.some((v) => v.getTargetID() === follow.getTargetID()),
        () =>
          Promise.resolve(
            Result.err(
              new AccountAlreadyFollowingError('already following', {
                cause: null,
              }),
            ),
          ),
      )
      .runWith(({ follow }) =>
        monad.map(() => [])(this.#followRepository.follow(follow)),
      )
      .runWith(({ follow }) =>
        monad.map(() => [])(
          this.#eventPublisher.publishMany(follow.pullEvents()),
        ),
      )
      .finish(({ follow }) => follow);
  }
}

export const followSymbol = Ether.newEtherSymbol<FollowService>();
export const follow = Ether.newEther(
  followSymbol,
  ({ followRepository, accountRepository, clock, eventPublisher }) =>
    new FollowService(
      followRepository,
      accountRepository,
      clock,
      eventPublisher,
    ),
  {
    followRepository: followRepoSymbol,
    accountRepository: accountRepoSymbol,
    clock: clockSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
