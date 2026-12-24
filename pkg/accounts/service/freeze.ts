import { Cat, Ether, Option, Promise, type Result } from '@mikuroxina/mini-fn';
import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { Account, AccountID, AccountName } from '../model/account.ts';
import { AccountNotFoundError } from '../model/errors.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
} from '../model/repository.ts';
import {
  AccountModerationAction,
  AccountModerationPolicy,
} from '../policy/accountModerationPolicy.ts';
import { actorContextOf } from '../policy/actorState.ts';
import { authorizedActor, findActor } from './actorLookup.ts';
import { type SessionService, sessionServiceSymbol } from './session.ts';

export class FreezeService {
  readonly #accountRepository: AccountRepository;
  readonly #sessionService: SessionService;
  readonly #eventPublisher: EventPublisher;
  constructor(
    accountRepository: AccountRepository,
    sessionService: SessionService,
    eventPublisher: EventPublisher,
  ) {
    this.#accountRepository = accountRepository;
    this.#sessionService = sessionService;
    this.#eventPublisher = eventPublisher;
  }

  async setFreeze(
    principal: Principal<AccountID>,
    targetName: AccountName,
  ): Promise<Result.Result<Error, boolean>> {
    const monad = Promise.resultMonad<Error>();

    return (
      Cat.doT(monad)
        .addM('account', this.#findAccount(targetName))
        .addM('actor', findActor(this.#accountRepository, principal))
        .runWith(({ account, actor }) =>
          monad.map(() => [])(
            Promise.resolve(
              AccountModerationPolicy.authorize(
                principal,
                AccountModerationAction.freeze,
                account.getID(),
                {
                  ...actorContextOf(actor),
                  target: { role: account.getRole() },
                },
              ),
            ),
          ),
        )
        .addMWith('actorAccount', ({ actor }) =>
          Promise.resolve(authorizedActor(actor)),
        )
        .runWith(({ account, actorAccount }) =>
          monad.map(() => [])(
            Promise.resolve(account.setFreeze(actorAccount.getID())),
          ),
        )
        // Revoked before saving, because a frozen account cannot be frozen again to retry a failed revocation.
        .runWith(({ account }) =>
          monad.map(() => [])(
            this.#sessionService.forceRevokeAccountAllSessions(account.getID()),
          ),
        )
        .runWith(({ account }) =>
          monad.map(() => [])(this.#accountRepository.edit(account)),
        )
        .runWith(({ account }) => monad.map(() => [])(this.#publish(account)))
        .finish(() => true)
    );
  }

  #publish(account: Account): Promise<Result.Result<Error, void>> {
    return this.#eventPublisher.publishMany(account.pullEvents());
  }

  #findAccount(name: AccountName): Promise<Result.Result<Error, Account>> {
    return this.#accountRepository
      .findByName(name)
      .then(
        Option.okOr(
          new AccountNotFoundError('account not found', { cause: null }),
        ),
      );
  }
}

export const freezeSymbol = Ether.newEtherSymbol<FreezeService>();
export const freeze = Ether.newEther(
  freezeSymbol,
  ({ accountRepository, sessionService, eventPublisher }) =>
    new FreezeService(accountRepository, sessionService, eventPublisher),
  {
    accountRepository: accountRepoSymbol,
    sessionService: sessionServiceSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
