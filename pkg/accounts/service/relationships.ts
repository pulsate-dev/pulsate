import { Cat, Ether, Option, Promise, type Result } from '@mikuroxina/mini-fn';

import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID } from '../model/account.ts';
import { AccountNotFoundError } from '../model/errors.ts';
import { isFollowedBy, isFollowing } from '../model/followDomainService.ts';
import {
  type AccountFollowRepository,
  type AccountRepository,
  accountRepoSymbol,
  followRepoSymbol,
} from '../model/repository.ts';
import { actorContextOf } from '../policy/actorState.ts';
import {
  RelationshipAction,
  RelationshipPolicy,
} from '../policy/relationshipPolicy.ts';
import { authorizedActor, findActor } from './actorLookup.ts';

export interface AccountRelationships {
  id: AccountID;
  isFollowed: boolean;
  isFollowing: boolean;
  isFollowRequesting: boolean;
}

export class FetchRelationshipService {
  readonly #accountFollowRepository: AccountFollowRepository;
  readonly #accountRepository: AccountRepository;
  constructor(
    accountFollowRepository: AccountFollowRepository,
    accountRepository: AccountRepository,
  ) {
    this.#accountFollowRepository = accountFollowRepository;
    this.#accountRepository = accountRepository;
  }

  async checkRelationships(
    principal: Principal<AccountID>,
    targetAccountID: AccountID,
  ): Promise<Result.Result<Error, AccountRelationships>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'targetAccount',
        this.#accountRepository.findByID(targetAccountID).then(
          Option.okOr(
            new AccountNotFoundError('target account not found', {
              cause: null,
            }),
          ),
        ),
      )
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ actor }) =>
        monad.map(() => [])(
          Promise.resolve(
            RelationshipPolicy.authorize(
              principal,
              RelationshipAction.read,
              targetAccountID,
              actorContextOf(actor),
            ),
          ),
        ),
      )
      .addMWith('fromAccount', ({ actor }) =>
        Promise.resolve(authorizedActor(actor)),
      )
      .addMWith('followers', ({ fromAccount }) =>
        this.#accountFollowRepository.fetchAllFollowers(fromAccount.getID()),
      )
      .addMWith('following', ({ fromAccount }) =>
        this.#accountFollowRepository.fetchAllFollowing(fromAccount.getID()),
      )
      .finish(({ followers, following }) => ({
        id: targetAccountID,
        isFollowed: isFollowedBy(followers, targetAccountID),
        isFollowing: isFollowing(following, targetAccountID),
        // ToDo: implement follow request feature
        isFollowRequesting: false,
      }));
  }
}

export const fetchRelationshipSymbol =
  Ether.newEtherSymbol<FetchRelationshipService>();
export const fetchRelationship = Ether.newEther(
  fetchRelationshipSymbol,
  ({ accountRepository, followRepository }) =>
    new FetchRelationshipService(followRepository, accountRepository),
  { followRepository: followRepoSymbol, accountRepository: accountRepoSymbol },
);
