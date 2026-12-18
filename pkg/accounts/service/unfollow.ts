import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';

import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import { type Clock, clockSymbol } from '../../internal/id/mod.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID, AccountName } from '../model/account.ts';
import {
  AccountNotFollowingError,
  AccountNotFoundError,
} from '../model/errors.ts';
import {
  type AccountFollowRepository,
  type AccountRepository,
  accountRepoSymbol,
  followRepoSymbol,
} from '../model/repository.ts';
import { actorContextOf } from '../policy/actorState.ts';
import { FollowAction, FollowPolicy } from '../policy/followPolicy.ts';
import { authorizedActor, findActor } from './actorLookup.ts';

export class UnfollowService {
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
  ): Promise<Option.Option<Error>> {
    const monad = Promise.resultMonad<Error>();

    const res = await Cat.doT(monad)
      .addM(
        'targetAccount',
        this.#accountRepository.findByName(target).then(
          Option.okOr(
            new AccountNotFoundError('target account not found', {
              cause: null,
            }),
          ),
        ),
      )
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ targetAccount, actor }) =>
        monad.map(() => [])(
          Promise.resolve(
            FollowPolicy.authorize(
              principal,
              FollowAction.unfollow,
              targetAccount.getID(),
              actorContextOf(actor),
            ),
          ),
        ),
      )
      .addMWith('fromAccount', ({ actor }) =>
        Promise.resolve(authorizedActor(actor)),
      )
      .addMWith('allFollows', ({ fromAccount }) =>
        this.#followRepository.fetchAllFollowing(fromAccount.getID()),
      )
      .addMWith('follow', async ({ allFollows, targetAccount }) => {
        const follow = allFollows.find(
          (item) => item.getTargetID() === targetAccount.getID(),
        );
        return follow
          ? Result.ok(follow)
          : Result.err(
              new AccountNotFollowingError('not following', {
                cause: null,
              }),
            );
      })
      .runWith(({ follow }) =>
        Promise.resolve(
          follow.delete(new Date(Number(this.#clock.now()))),
        ).then(Result.map(() => [])),
      )
      .runWith(({ follow }) =>
        monad.map(() => [])(this.#followRepository.unfollow(follow)),
      )
      .runWith(({ follow }) =>
        monad.map(() => [])(
          this.#eventPublisher.publishMany(follow.pullEvents()),
        ),
      )
      .finish(() => []);

    return Result.optionErr(res);
  }
}

export const unfollowSymbol = Ether.newEtherSymbol<UnfollowService>();
export const unfollow = Ether.newEther(
  unfollowSymbol,
  ({ accountFollowRepository, accountRepository, clock, eventPublisher }) =>
    new UnfollowService(
      accountFollowRepository,
      accountRepository,
      clock,
      eventPublisher,
    ),
  {
    accountFollowRepository: followRepoSymbol,
    accountRepository: accountRepoSymbol,
    clock: clockSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
