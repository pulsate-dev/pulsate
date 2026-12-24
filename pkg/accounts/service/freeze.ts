import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';
import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import { type Clock, clockSymbol } from '../../internal/id/mod.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { Account, AccountID, AccountName } from '../model/account.ts';
import {
  AccountAlreadyFrozenError,
  AccountNotFoundError,
} from '../model/errors.ts';
import { FrozenAccount } from '../model/frozenAccount.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
  type FrozenAccountRepository,
  frozenAccountRepoSymbol,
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
  readonly #frozenAccountRepository: FrozenAccountRepository;
  readonly #sessionService: SessionService;
  readonly #clock: Clock;
  readonly #eventPublisher: EventPublisher;
  constructor(args: {
    accountRepository: AccountRepository;
    frozenAccountRepository: FrozenAccountRepository;
    sessionService: SessionService;
    clock: Clock;
    eventPublisher: EventPublisher;
  }) {
    this.#accountRepository = args.accountRepository;
    this.#frozenAccountRepository = args.frozenAccountRepository;
    this.#sessionService = args.sessionService;
    this.#clock = args.clock;
    this.#eventPublisher = args.eventPublisher;
  }

  async setFreeze(
    principal: Principal<AccountID>,
    targetName: AccountName,
  ): Promise<Result.Result<Error, boolean>> {
    const monad = Promise.resultMonad<Error>();

    return (
      Cat.doT(monad)
        .addM('target', this.#findTarget(targetName))
        .addM('actor', findActor(this.#accountRepository, principal))
        .runWith(({ target, actor }) =>
          monad.map(() => [])(
            Promise.resolve(
              AccountModerationPolicy.authorize(
                principal,
                AccountModerationAction.freeze,
                target.getID(),
                {
                  ...actorContextOf(actor),
                  target: { role: target.getRole() },
                },
              ),
            ),
          ),
        )
        .addMWith('actorAccount', ({ actor }) =>
          Promise.resolve(authorizedActor(actor)),
        )
        .addMWith('frozenAccount', ({ target, actorAccount }) =>
          Promise.resolve(this.#freeze(target, actorAccount.getID())),
        )
        // Revoked before saving, because a frozen account cannot be frozen again to retry a failed revocation.
        .runWith(({ target }) =>
          monad.map(() => [])(
            this.#sessionService.forceRevokeAccountAllSessions(target.getID()),
          ),
        )
        .runWith(({ frozenAccount }) =>
          monad.map(() => [])(
            this.#frozenAccountRepository.create(frozenAccount),
          ),
        )
        .runWith(({ frozenAccount }) =>
          monad.map(() => [])(
            this.#eventPublisher.publishMany(frozenAccount.pullEvents()),
          ),
        )
        .finish(() => true)
    );
  }

  #freeze(
    target: Account | FrozenAccount,
    actor: AccountID,
  ): Result.Result<Error, FrozenAccount> {
    if (target instanceof FrozenAccount) {
      return Result.err(
        new AccountAlreadyFrozenError('account already frozen'),
      );
    }
    return Result.ok(
      FrozenAccount.new(
        {
          id: target.getID(),
          name: target.getName(),
          mail: target.getMail(),
          passphraseHash: target.getPassphraseHash(),
          role: target.getRole(),
          frozenAt: new Date(Number(this.#clock.now())),
        },
        actor,
      ),
    );
  }

  async #findTarget(
    name: AccountName,
  ): Promise<Result.Result<Error, Account | FrozenAccount>> {
    const account = await this.#accountRepository.findByName(name);
    if (Option.isSome(account)) {
      return Result.ok(Option.unwrap(account));
    }
    return Option.okOr<Error>(
      new AccountNotFoundError('account not found', { cause: null }),
    )(await this.#frozenAccountRepository.findByName(name));
  }
}

export const freezeSymbol = Ether.newEtherSymbol<FreezeService>();
export const freeze = Ether.newEther(
  freezeSymbol,
  (deps) => new FreezeService(deps),
  {
    accountRepository: accountRepoSymbol,
    frozenAccountRepository: frozenAccountRepoSymbol,
    sessionService: sessionServiceSymbol,
    clock: clockSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
