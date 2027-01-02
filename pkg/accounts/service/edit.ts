import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';
import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import {
  type PasswordEncoder,
  passwordEncoderSymbol,
} from '../../internal/password/mod.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import { Account, type AccountID, type AccountName } from '../model/account.ts';
import {
  AccountAuthenticationFailedError,
  AccountInternalError,
  AccountMailAddressAlreadyInUseError,
  AccountNotFoundError,
} from '../model/errors.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
  type FrozenAccountRepository,
  frozenAccountRepoSymbol,
} from '../model/repository.ts';
import { AccountAction, AccountPolicy } from '../policy/accountPolicy.ts';
import { actorStateOf } from '../policy/actorState.ts';
import { findActor } from './actorLookup.ts';
import { type SessionService, sessionServiceSymbol } from './session.ts';

export class EditService {
  #accountRepository: AccountRepository;
  #frozenAccountRepository: FrozenAccountRepository;
  #passwordEncoder: PasswordEncoder;
  #eventPublisher: EventPublisher;
  #sessionService: SessionService;
  constructor(
    accountRepository: AccountRepository,
    frozenAccountRepository: FrozenAccountRepository,
    passwordEncoder: PasswordEncoder,
    eventPublisher: EventPublisher,
    sessionService: SessionService,
  ) {
    this.#accountRepository = accountRepository;
    this.#frozenAccountRepository = frozenAccountRepository;
    this.#passwordEncoder = passwordEncoder;
    this.#eventPublisher = eventPublisher;
    this.#sessionService = sessionService;
  }

  // NOTE: The policy only allows editing one's own account, so the target ID is also the ID of the editor passed to the model.
  async editNickname(
    principal: Principal<AccountID>,
    target: AccountName,
    nickname: string,
  ): Promise<Result.Result<Error, boolean>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('account', this.findAccount(target, 'account not found'))
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ account, actor }) =>
        monad.map(() => [])(
          Promise.resolve(this.#authorize(principal, actor, account)),
        ),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(
          Promise.resolve(account.setNickName(nickname, account.getID())),
        ),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(this.#accountRepository.edit(account)),
      )
      .runWith(({ account }) => monad.map(() => [])(this.publish(account)))
      .finish(() => true);
  }

  /** Returns the account whose passphrase may be changed, without changing it. */
  async checkPassphraseChange(
    principal: Principal<AccountID>,
    target: AccountName,
    newPassphrase: string,
    currentPassphrase: string,
  ): Promise<Result.Result<Error, Account>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('account', this.findAccount(target, 'account not found'))
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ account, actor }) =>
        monad.map(() => [])(
          Promise.resolve(this.#authorize(principal, actor, account)),
        ),
      )
      // The session alone is not enough, so that a stolen token cannot take over the account.
      .addMWith('isMatch', ({ account }) =>
        this.#passwordEncoder
          .isMatchPassword(currentPassphrase, account.getPassphraseHash() ?? '')
          .then(Result.ok),
      )
      .when(
        ({ isMatch }) => !isMatch,
        () =>
          Promise.resolve(
            Result.err(
              new AccountAuthenticationFailedError(
                'Current passphrase is incorrect',
                { cause: null },
              ),
            ),
          ),
      )
      .runWith(() =>
        monad.map(() => [])(
          Promise.resolve(Account.validatePassphrase(newPassphrase)),
        ),
      )
      .finish(({ account }) => account);
  }

  async editPassphrase(
    principal: Principal<AccountID>,
    target: AccountName,
    newPassphrase: string,
    currentPassphrase: string,
  ): Promise<Result.Result<Error, boolean>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'account',
        this.checkPassphraseChange(
          principal,
          target,
          newPassphrase,
          currentPassphrase,
        ),
      )
      .addMWith('encoded', () =>
        this.#passwordEncoder
          .encodePassword(newPassphrase)
          .then(Result.ok)
          .catch((e) =>
            Result.err(
              new AccountInternalError('failed to encode passphrase', {
                cause: e,
              }),
            ),
          ),
      )
      .runWith(({ account, encoded }) =>
        monad.map(() => [])(
          Promise.resolve(account.setPassphraseHash(encoded)),
        ),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(
          this.#sessionService.forceRevokeAccountAllSessions(account.getID()),
        ),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(this.#accountRepository.edit(account)),
      )
      // Revoked again, since a login may have used the old passphrase before it was overwritten.
      .runWith(({ account }) =>
        monad.map(() => [])(
          this.#sessionService.forceRevokeAccountAllSessions(account.getID()),
        ),
      )
      .runWith(({ account }) => monad.map(() => [])(this.publish(account)))
      .finish(() => true);
  }

  async editEmail(
    principal: Principal<AccountID>,
    target: AccountName,
    newEmail: string,
  ): Promise<Result.Result<Error, boolean>> {
    const monad = Promise.resultMonad<Error>();

    // TODO: add a process to check the email is active
    return Cat.doT(monad)
      .addM('account', this.findAccount(target, 'account not found'))
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ account, actor }) =>
        monad.map(() => [])(
          Promise.resolve(this.#authorize(principal, actor, account)),
        ),
      )
      .runWith(() =>
        monad.map(() => [])(this.#checkNotUsedByFrozenAccount(newEmail)),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(
          Promise.resolve(account.setMail(newEmail, account.getID())),
        ),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(this.#accountRepository.edit(account)),
      )
      .runWith(({ account }) => monad.map(() => [])(this.publish(account)))
      .finish(() => true);
  }

  async editBio(
    principal: Principal<AccountID>,
    target: AccountName,
    bio: string,
  ): Promise<Result.Result<Error, boolean>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('account', this.findAccount(target, 'account not found'))
      .addM('actor', findActor(this.#accountRepository, principal))
      .runWith(({ account, actor }) =>
        monad.map(() => [])(
          Promise.resolve(this.#authorize(principal, actor, account)),
        ),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(
          Promise.resolve(account.setBio(bio, account.getID())),
        ),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(this.#accountRepository.edit(account)),
      )
      .runWith(({ account }) => monad.map(() => [])(this.publish(account)))
      .finish(() => true);
  }

  // The unique constraint behind AccountRepository.edit does not cover frozen accounts, which are in another table.
  async #checkNotUsedByFrozenAccount(
    mail: string,
  ): Promise<Result.Result<Error, void>> {
    return Option.isSome(await this.#frozenAccountRepository.findByMail(mail))
      ? Result.err(
          new AccountMailAddressAlreadyInUseError(
            'mail address is already in use',
            { cause: null },
          ),
        )
      : Result.ok(undefined);
  }

  private publish(account: Account): Promise<Result.Result<Error, void>> {
    return this.#eventPublisher.publishMany(account.pullEvents());
  }

  private findAccount(
    name: AccountName,
    notFoundMessage: string,
  ): Promise<Result.Result<Error, Account>> {
    return this.#accountRepository
      .findByName(name)
      .then(
        Option.okOr(new AccountNotFoundError(notFoundMessage, { cause: null })),
      );
  }

  #authorize(
    principal: Principal<AccountID>,
    actor: Option.Option<Account>,
    account: Account,
  ): Result.Result<Error, void> {
    return AccountPolicy.authorize(
      principal,
      AccountAction.edit,
      account.getID(),
      {
        actor: Option.map(actorStateOf)(actor),
      },
    );
  }
}

export const editSymbol = Ether.newEtherSymbol<EditService>();
export const edit = Ether.newEther(
  editSymbol,
  ({
    accountRepository,
    frozenAccountRepository,
    passwordEncoder,
    eventPublisher,
    sessionService,
  }) =>
    new EditService(
      accountRepository,
      frozenAccountRepository,
      passwordEncoder,
      eventPublisher,
      sessionService,
    ),
  {
    accountRepository: accountRepoSymbol,
    frozenAccountRepository: frozenAccountRepoSymbol,
    passwordEncoder: passwordEncoderSymbol,
    eventPublisher: eventPublisherSymbol,
    sessionService: sessionServiceSymbol,
  },
);
