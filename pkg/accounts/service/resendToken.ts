import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';

import {
  type NotificationModuleFacade,
  notificationModuleFacadeSymbol,
} from '../../intermodule/notification.ts';
import type { AccountName } from '../model/account.ts';
import {
  AccountMailAddressAlreadyVerifiedError,
  AccountNotFoundError,
} from '../model/errors.ts';
import type { InactiveAccount } from '../model/inactiveAccount.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
  type InactiveAccountRepository,
  inactiveAccountRepoSymbol,
} from '../model/repository.ts';
import {
  type VerifyAccountTokenService,
  verifyAccountTokenSymbol,
} from './verifyToken.ts';

export class ResendVerifyTokenService {
  readonly #inactiveAccountRepository: InactiveAccountRepository;
  readonly #accountRepository: AccountRepository;
  readonly #verifyAccountTokenService: VerifyAccountTokenService;
  readonly #notificationModule: NotificationModuleFacade;

  constructor(
    inactiveAccountRepository: InactiveAccountRepository,
    accountRepository: AccountRepository,
    verifyAccountTokenService: VerifyAccountTokenService,
    notificationModule: NotificationModuleFacade,
  ) {
    this.#inactiveAccountRepository = inactiveAccountRepository;
    this.#accountRepository = accountRepository;
    this.#verifyAccountTokenService = verifyAccountTokenService;
    this.#notificationModule = notificationModule;
  }

  async handle(name: AccountName): Promise<Option.Option<Error>> {
    const monad = Promise.resultMonad<Error>();

    const res = await Cat.doT(monad)
      .addM('account', this.#findUnverified(name))
      .addMWith('token', ({ account }) =>
        this.#verifyAccountTokenService.generate(account.getName()),
      )
      .runWith(({ account, token }) =>
        this.#notificationModule
          .sendEmailNotification({
            to: account.getMail(),
            subject: 'Verify your email address',
            body: `Please verify your email address using the following token: ${token}`,
          })
          .then(() => Result.ok([])),
      )
      .finish(() => undefined);

    return Result.optionErr(res);
  }

  async #findUnverified(
    name: AccountName,
  ): Promise<Result.Result<Error, InactiveAccount>> {
    const inactiveAccount =
      await this.#inactiveAccountRepository.findByName(name);
    if (Option.isSome(inactiveAccount)) {
      return Result.ok(Option.unwrap(inactiveAccount));
    }

    if (Option.isSome(await this.#accountRepository.findByName(name))) {
      return Result.err(
        new AccountMailAddressAlreadyVerifiedError(
          'account is already verified',
          { cause: null },
        ),
      );
    }
    return Result.err(
      new AccountNotFoundError('account not found', { cause: null }),
    );
  }
}

export const resendTokenSymbol =
  Ether.newEtherSymbol<ResendVerifyTokenService>();
export const resendToken = Ether.newEther(
  resendTokenSymbol,
  ({
    inactiveAccountRepository,
    accountRepository,
    verifyAccountTokenService,
    notificationModule,
  }) =>
    new ResendVerifyTokenService(
      inactiveAccountRepository,
      accountRepository,
      verifyAccountTokenService,
      notificationModule,
    ),
  {
    inactiveAccountRepository: inactiveAccountRepoSymbol,
    accountRepository: accountRepoSymbol,
    verifyAccountTokenService: verifyAccountTokenSymbol,
    notificationModule: notificationModuleFacadeSymbol,
  },
);
