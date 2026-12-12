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

export class SilenceService {
  readonly #accountRepository: AccountRepository;
  readonly #eventPublisher: EventPublisher;
  constructor(
    accountRepository: AccountRepository,
    eventPublisher: EventPublisher,
  ) {
    this.#accountRepository = accountRepository;
    this.#eventPublisher = eventPublisher;
  }

  async setSilence(
    principal: Principal<AccountID>,
    targetName: AccountName,
  ): Promise<Result.Result<Error, boolean>> {
    return this.#handle(
      principal,
      targetName,
      AccountModerationAction.silence,
      (account, actorID) => account.setSilence(actorID),
    );
  }

  async undoSilence(
    principal: Principal<AccountID>,
    targetName: AccountName,
  ): Promise<Result.Result<Error, boolean>> {
    return this.#handle(
      principal,
      targetName,
      AccountModerationAction.unsilence,
      (account, actorID) => account.undoSilence(actorID),
    );
  }

  #handle(
    principal: Principal<AccountID>,
    targetName: AccountName,
    action: AccountModerationAction,
    apply: (account: Account, actorID: AccountID) => Result.Result<Error, void>,
  ): Promise<Result.Result<Error, boolean>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('account', this.#findAccount(targetName))
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ account, actor }) =>
        monad.map(() => [])(
          Promise.resolve(
            AccountModerationPolicy.authorize(
              principal,
              action,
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
          Promise.resolve(apply(account, actorAccount.getID())),
        ),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(this.#accountRepository.edit(account)),
      )
      .runWith(({ account }) => monad.map(() => [])(this.#publish(account)))
      .finish(() => true);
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

export const silenceSymbol = Ether.newEtherSymbol<SilenceService>();
export const silence = Ether.newEther(
  silenceSymbol,
  ({ accountRepository, eventPublisher }) =>
    new SilenceService(accountRepository, eventPublisher),
  {
    accountRepository: accountRepoSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
