import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';
import {
  type NotificationModuleFacade,
  notificationModuleFacadeSymbol,
} from '../../intermodule/notification.ts';
import {
  type EventPublisher,
  eventPublisherSymbol,
} from '../../internal/event/mod.ts';
import {
  type SnowflakeIDGenerator,
  snowflakeIDGeneratorSymbol,
} from '../../internal/id/mod.ts';
import {
  type PasswordEncoder,
  passwordEncoderSymbol,
} from '../../internal/password/mod.ts';
import {
  Account,
  type AccountName,
  type AccountRole,
} from '../model/account.ts';
import {
  AccountMailAddressAlreadyInUseError,
  AccountNameAlreadyInUseError,
} from '../model/errors.ts';
import { InactiveAccount } from '../model/inactiveAccount.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
  type FrozenAccountRepository,
  frozenAccountRepoSymbol,
  type InactiveAccountRepository,
  inactiveAccountRepoSymbol,
} from '../model/repository.ts';
import {
  type VerifyAccountTokenService,
  verifyAccountTokenSymbol,
} from './verifyToken.ts';

export class RegisterService {
  readonly #inactiveAccountRepository: InactiveAccountRepository;
  readonly #accountRepository: AccountRepository;
  readonly #frozenAccountRepository: FrozenAccountRepository;
  readonly #snowflakeIDGenerator: SnowflakeIDGenerator;
  readonly #passwordEncoder: PasswordEncoder;
  readonly #notificationModule: NotificationModuleFacade;
  readonly #verifyAccountTokenService: VerifyAccountTokenService;
  readonly #eventPublisher: EventPublisher;

  constructor(arg: {
    repository: InactiveAccountRepository;
    accountRepository: AccountRepository;
    frozenAccountRepository: FrozenAccountRepository;
    idGenerator: SnowflakeIDGenerator;
    passwordEncoder: PasswordEncoder;
    notificationModule: NotificationModuleFacade;
    verifyAccountTokenService: VerifyAccountTokenService;
    eventPublisher: EventPublisher;
  }) {
    this.#inactiveAccountRepository = arg.repository;
    this.#accountRepository = arg.accountRepository;
    this.#frozenAccountRepository = arg.frozenAccountRepository;
    this.#snowflakeIDGenerator = arg.idGenerator;
    this.#passwordEncoder = arg.passwordEncoder;
    this.#notificationModule = arg.notificationModule;
    this.#verifyAccountTokenService = arg.verifyAccountTokenService;
    this.#eventPublisher = arg.eventPublisher;
  }

  public async handle(
    name: AccountName,
    mail: string,
    passphrase: string,
    role: AccountRole,
  ): Promise<Result.Result<Error, InactiveAccount>> {
    const monad = Promise.resultMonad<Error>();

    // ToDo: Notification Body
    return Cat.doT(monad)
      .run(monad.map(() => [])(this.#checkUnused(name, mail)))
      .runWith(() =>
        monad.map(() => [])(
          Promise.resolve(Account.validatePassphrase(passphrase)),
        ),
      )
      .addMWith('passphraseHash', () =>
        this.#passwordEncoder.encodePassword(passphrase).then(Result.ok),
      )
      .addM(
        'generatedID',
        Promise.resolve(this.#snowflakeIDGenerator.generate<Account>()),
      )
      .addMWith('account', ({ generatedID, passphraseHash }) =>
        Promise.resolve(
          InactiveAccount.new(
            {
              id: generatedID,
              name,
              mail,
              passphraseHash,
              role,
            },
            Option.none(),
          ),
        ),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(this.#inactiveAccountRepository.create(account)),
      )
      .addMWith('token', ({ account }) =>
        this.#verifyAccountTokenService.generate(account.getName()),
      )
      .runWith(({ account, token }) =>
        monad.map(() => [])(this.#sendVerifyToken(account, token)),
      )
      .runWith(({ account }) =>
        monad.map(() => [])(
          this.#eventPublisher.publishMany(account.pullEvents()),
        ),
      )
      .finish(({ account }) => account);
  }

  // NOTE: The account is removed when the mail cannot be sent, so that the same name and mail address can be registered again.
  async #sendVerifyToken(
    account: InactiveAccount,
    token: string,
  ): Promise<Result.Result<Error, void>> {
    const sent = await this.#notificationModule.sendEmailNotification({
      to: account.getMail(),
      subject: 'Verify your email address',
      body: `token: ${token}`,
    });
    if (Result.isOk(sent)) {
      return sent;
    }

    // NOTE: The token refers to the account, so it has to go first.
    const revoked = await this.#verifyAccountTokenService.revoke(
      account.getID(),
    );
    if (Result.isErr(revoked)) {
      return revoked;
    }
    const deleted = await this.#inactiveAccountRepository.delete(
      account.getID(),
    );
    if (Result.isErr(deleted)) {
      return deleted;
    }
    return sent;
  }

  // A name and a mail address are shared by verified, unverified and frozen accounts.
  // Frozen ones are read last, because freezing moves an account there and reading it earlier could miss both.
  async #checkUnused(
    name: AccountName,
    mail: string,
  ): Promise<Result.Result<Error, void>> {
    if (await this.#isNameUsed(name)) {
      return Result.err(
        new AccountNameAlreadyInUseError('account name is already in use', {
          cause: null,
        }),
      );
    }
    if (await this.#isMailUsed(mail)) {
      return Result.err(
        new AccountMailAddressAlreadyInUseError(
          'mail address is already in use',
          { cause: null },
        ),
      );
    }
    return Result.ok(undefined);
  }

  async #isNameUsed(name: AccountName): Promise<boolean> {
    const [verified, unverified] = await Promise.product(
      this.#accountRepository.findByName(name),
    )(this.#inactiveAccountRepository.findByName(name));
    return (
      Option.isSome(verified) ||
      Option.isSome(unverified) ||
      Option.isSome(await this.#frozenAccountRepository.findByName(name))
    );
  }

  async #isMailUsed(mail: string): Promise<boolean> {
    const [verified, unverified] = await Promise.product(
      this.#accountRepository.findByMail(mail),
    )(this.#inactiveAccountRepository.findByMail(mail));
    return (
      Option.isSome(verified) ||
      Option.isSome(unverified) ||
      Option.isSome(await this.#frozenAccountRepository.findByMail(mail))
    );
  }
}

export const registerSymbol = Ether.newEtherSymbol<RegisterService>();
export const register = Ether.newEther(
  registerSymbol,
  (deps) => new RegisterService(deps),
  {
    repository: inactiveAccountRepoSymbol,
    accountRepository: accountRepoSymbol,
    frozenAccountRepository: frozenAccountRepoSymbol,
    idGenerator: snowflakeIDGeneratorSymbol,
    passwordEncoder: passwordEncoderSymbol,
    notificationModule: notificationModuleFacadeSymbol,
    verifyAccountTokenService: verifyAccountTokenSymbol,
    eventPublisher: eventPublisherSymbol,
  },
);
