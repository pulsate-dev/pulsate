import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';
import type { Account, AccountID } from '../model/account.ts';
import {
  AccountAuthenticationTokenInvalidError,
  AccountLoginRejectedError,
} from '../model/errors.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
  type FrozenAccountRepository,
  frozenAccountRepoSymbol,
} from '../model/repository.ts';
import type { SessionID } from '../model/session.ts';
import {
  type AuthenticationToken,
  type AuthenticationTokenService,
  authenticateTokenSymbol,
  type RefreshToken,
} from './authenticationTokenService.ts';
import { type SessionService, sessionServiceSymbol } from './session.ts';

export class RefreshService {
  readonly #accountRepository: AccountRepository;
  readonly #frozenAccountRepository: FrozenAccountRepository;
  readonly #authenticationTokenService: AuthenticationTokenService;
  readonly #sessionService: SessionService;

  constructor(args: {
    accountRepository: AccountRepository;
    frozenAccountRepository: FrozenAccountRepository;
    authenticationTokenService: AuthenticationTokenService;
    sessionService: SessionService;
  }) {
    this.#accountRepository = args.accountRepository;
    this.#frozenAccountRepository = args.frozenAccountRepository;
    this.#authenticationTokenService = args.authenticationTokenService;
    this.#sessionService = args.sessionService;
  }

  async handle(
    refreshToken: RefreshToken,
  ): Promise<Result.Result<Error, AuthenticationToken>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('session', this.#authenticationTokenService.inspect(refreshToken))
      .addMWith('account', ({ session }) =>
        this.#findAccount(session.accountID as AccountID),
      )
      .when(
        // Checked before the session, because freezing revokes it and the reason would be lost.
        ({ account }) => account.isFrozen(),
        () =>
          Promise.resolve(
            Result.err(
              new AccountLoginRejectedError('Account is frozen', {
                cause: null,
              }),
            ),
          ),
      )
      .runWith(({ session }) =>
        monad.map(() => [])(
          this.#sessionService.verify(
            session.accountID as AccountID,
            session.sessionID as SessionID,
          ),
        ),
      )
      .addMWith('accessToken', () =>
        this.#authenticationTokenService.renewAuthToken(refreshToken),
      )
      .finish(({ accessToken }) => accessToken);
  }

  async #findAccount(id: AccountID): Promise<Result.Result<Error, Account>> {
    const account = await this.#accountRepository.findByID(id);
    if (Option.isSome(account)) {
      return Result.ok(Option.unwrap(account));
    }

    const frozen = await this.#frozenAccountRepository.findByID(id);
    return Result.err(
      Option.isSome(frozen)
        ? new AccountLoginRejectedError('Account is frozen', { cause: null })
        : new AccountAuthenticationTokenInvalidError(
            'Account of the token does not exist',
            { cause: null },
          ),
    );
  }
}

export const refreshSymbol = Ether.newEtherSymbol<RefreshService>();
export const refresh = Ether.newEther(
  refreshSymbol,
  (deps) => new RefreshService(deps),
  {
    accountRepository: accountRepoSymbol,
    frozenAccountRepository: frozenAccountRepoSymbol,
    authenticationTokenService: authenticateTokenSymbol,
    sessionService: sessionServiceSymbol,
  },
);
