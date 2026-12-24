import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../model/account.ts';
import {
  AccountAuthenticationTokenInvalidError,
  AccountLoginRejectedError,
} from '../model/errors.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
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
  readonly #authenticationTokenService: AuthenticationTokenService;
  readonly #sessionService: SessionService;

  constructor(args: {
    accountRepository: AccountRepository;
    authenticationTokenService: AuthenticationTokenService;
    sessionService: SessionService;
  }) {
    this.#accountRepository = args.accountRepository;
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
        this.#accountRepository
          .findByID(session.accountID as AccountID)
          .then(
            Option.okOr(
              new AccountAuthenticationTokenInvalidError(
                'Account of the token does not exist',
                { cause: null },
              ),
            ),
          ),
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
}

export const refreshSymbol = Ether.newEtherSymbol<RefreshService>();
export const refresh = Ether.newEther(
  refreshSymbol,
  (deps) => new RefreshService(deps),
  {
    accountRepository: accountRepoSymbol,
    authenticationTokenService: authenticateTokenSymbol,
    sessionService: sessionServiceSymbol,
  },
);
