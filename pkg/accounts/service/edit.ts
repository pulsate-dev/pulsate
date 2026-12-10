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
import { AccountInternalError, AccountNotFoundError } from '../model/errors.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
} from '../model/repository.ts';
import { AccountAction, AccountPolicy } from '../policy/accountPolicy.ts';

export class EditService {
  #accountRepository: AccountRepository;
  #passwordEncoder: PasswordEncoder;
  #eventPublisher: EventPublisher;
  constructor(
    accountRepository: AccountRepository,
    passwordEncoder: PasswordEncoder,
    eventPublisher: EventPublisher,
  ) {
    this.#accountRepository = accountRepository;
    this.#passwordEncoder = passwordEncoder;
    this.#eventPublisher = eventPublisher;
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
      .addM('actor', this.#findActor(principal))
      .runWith(({ account, actor }) =>
        Promise.resolve(this.#authorize(principal, actor, account)).then(
          Result.map(() => []),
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

  async editPassphrase(
    principal: Principal<AccountID>,
    target: AccountName,
    newPassphrase: string,
  ): Promise<Result.Result<Error, boolean>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('account', this.findAccount(target, 'account not found'))
      .addM('actor', this.#findActor(principal))
      .runWith(({ account, actor }) =>
        Promise.resolve(this.#authorize(principal, actor, account)).then(
          Result.map(() => []),
        ),
      )
      .runWith(() =>
        monad.map(() => [])(
          Promise.resolve(Account.validatePassphrase(newPassphrase)),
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
        monad.map(() => [])(this.#accountRepository.edit(account)),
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
      .addM('actor', this.#findActor(principal))
      .runWith(({ account, actor }) =>
        Promise.resolve(this.#authorize(principal, actor, account)).then(
          Result.map(() => []),
        ),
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
      .addM('actor', this.#findActor(principal))
      .runWith(({ account, actor }) =>
        Promise.resolve(this.#authorize(principal, actor, account)).then(
          Result.map(() => []),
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

  // NOTE: An anonymous principal has no account to fetch, so the decision is left to the policy.
  #findActor(
    principal: Principal<AccountID>,
  ): Promise<Result.Result<Error, Option.Option<Account>>> {
    if (principal.kind === 'anonymous') {
      return Promise.resolve(Result.ok(Option.none()));
    }
    return this.#accountRepository
      .findByID(principal.accountId)
      .then(
        Option.okOr(
          new AccountNotFoundError('actor not found', { cause: null }),
        ),
      )
      .then(Result.map(Option.some));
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
        actor: Option.map((a: Account) => ({
          id: a.getID(),
          isFrozen: a.isFrozen(),
          isActivated: a.isActivated(),
        }))(actor),
      },
    );
  }
}

export const editSymbol = Ether.newEtherSymbol<EditService>();
export const edit = Ether.newEther(
  editSymbol,
  ({ accountRepository, passwordEncoder, eventPublisher }) =>
    new EditService(accountRepository, passwordEncoder, eventPublisher),
  {
    accountRepository: accountRepoSymbol,
    passwordEncoder: passwordEncoderSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
