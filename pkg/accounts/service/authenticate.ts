import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';

import { type Clock, clockSymbol } from '../../internal/id/mod.ts';
import {
  type PasswordEncoder,
  passwordEncoderSymbol,
} from '../../internal/password/mod.ts';
import {
  AccountAuthenticationFailedError,
  AccountInternalError,
  AccountLoginRejectedError,
  AccountNotFoundError,
} from '../model/errors.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
} from '../model/repository.ts';
import {
  type AuthenticationToken,
  type AuthenticationTokenService,
  authenticateTokenSymbol,
} from './authenticationTokenService.ts';
import { type SessionService, sessionServiceSymbol } from './session.ts';

// Note: 30 days. Also the lifetime of the refresh token.
const SESSION_LIFETIME_MS = 1000 * 60 * 60 * 24 * 30;

export class AuthenticateService {
  readonly #accountRepository: AccountRepository;
  readonly #authenticationTokenService: AuthenticationTokenService;
  readonly #passwordEncoder: PasswordEncoder;
  readonly #sessionService: SessionService;
  readonly #clock: Clock;

  constructor(args: {
    accountRepository: AccountRepository;
    authenticationTokenService: AuthenticationTokenService;
    passwordEncoder: PasswordEncoder;
    sessionService: SessionService;
    clock: Clock;
  }) {
    this.#accountRepository = args.accountRepository;
    this.#authenticationTokenService = args.authenticationTokenService;
    this.#passwordEncoder = args.passwordEncoder;
    this.#sessionService = args.sessionService;
    this.#clock = args.clock;
  }

  async handle(
    email: string,
    passphrase: string,
  ): Promise<Result.Result<Error, AuthenticationToken>> {
    const monad = Promise.resultMonad<Error>();
    // Reserved before the hash is read, so that revoking all sessions on a passphrase change also covers a login in progress.
    const reservation = this.#sessionService.reserve();

    return Cat.doT(monad)
      .addM('reservation', reservation)
      .addMWith('account', () =>
        this.#accountRepository
          .findByMail(email)
          .then(
            Option.okOr(
              new AccountNotFoundError('account not found', { cause: null }),
            ),
          ),
      )
      .addMWith('isMatch', ({ account }) =>
        this.#passwordEncoder
          .isMatchPassword(passphrase, account.getPassphraseHash() ?? '')
          .then(Result.ok),
      )
      .when(
        ({ isMatch }) => !isMatch,
        () =>
          Promise.resolve(
            Result.err(
              new AccountAuthenticationFailedError('Password is incorrect', {
                cause: null,
              }),
            ),
          ),
      )
      .when(
        // Checked after the passphrase so that the frozen state is not disclosed to others.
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
      .addMWith('session', ({ account, reservation }) =>
        this.#sessionService.create(
          reservation,
          account.getID(),
          new Date(Number(this.#clock.now()) + SESSION_LIFETIME_MS),
        ),
      )
      .addMWith('token', ({ account, session }) =>
        this.#authenticationTokenService
          .generate(
            account.getID(),
            account.getName(),
            session.getID(),
            session.getExpiresAt(),
          )
          .then(
            Option.okOr(
              new AccountInternalError(
                'Failed to generate authorization token',
                { cause: null },
              ),
            ),
          ),
      )
      .finish(({ token }) => token);
  }
}

export const authenticateSymbol = Ether.newEtherSymbol<AuthenticateService>();
export const authenticate = Ether.newEther(
  authenticateSymbol,
  (deps) => new AuthenticateService(deps),
  {
    accountRepository: accountRepoSymbol,
    authenticationTokenService: authenticateTokenSymbol,
    passwordEncoder: passwordEncoderSymbol,
    sessionService: sessionServiceSymbol,
    clock: clockSymbol,
  },
);
