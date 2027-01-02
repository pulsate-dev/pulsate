import { Cat, Ether, Option, Promise, Result } from '@mikuroxina/mini-fn';
import { type Clock, clockSymbol } from '../../internal/id/mod.ts';
import {
  type PasswordEncoder,
  passwordEncoderSymbol,
} from '../../internal/password/mod.ts';
import type { Account } from '../model/account.ts';
import {
  AccountAuthenticationFailedError,
  AccountInternalError,
  AccountLoginRejectedError,
  AccountNotFoundError,
} from '../model/errors.ts';
import {
  type AccountRepository,
  accountRepoSymbol,
  type FrozenAccountRepository,
  frozenAccountRepoSymbol,
} from '../model/repository.ts';
import {
  type AuthenticationTokenService,
  authenticateTokenSymbol,
  type TokenPair,
} from './authenticationTokenService.ts';
import { type SessionService, sessionServiceSymbol } from './session.ts';

// Note: 30 days. Also the lifetime of the refresh token.
const SESSION_LIFETIME_MS = 1000 * 60 * 60 * 24 * 30;

export class AuthenticateService {
  readonly #accountRepository: AccountRepository;
  readonly #frozenAccountRepository: FrozenAccountRepository;
  readonly #authenticationTokenService: AuthenticationTokenService;
  readonly #passwordEncoder: PasswordEncoder;
  readonly #sessionService: SessionService;
  readonly #clock: Clock;

  constructor(args: {
    accountRepository: AccountRepository;
    frozenAccountRepository: FrozenAccountRepository;
    authenticationTokenService: AuthenticationTokenService;
    passwordEncoder: PasswordEncoder;
    sessionService: SessionService;
    clock: Clock;
  }) {
    this.#accountRepository = args.accountRepository;
    this.#frozenAccountRepository = args.frozenAccountRepository;
    this.#authenticationTokenService = args.authenticationTokenService;
    this.#passwordEncoder = args.passwordEncoder;
    this.#sessionService = args.sessionService;
    this.#clock = args.clock;
  }

  async handle(
    email: string,
    passphrase: string,
  ): Promise<Result.Result<Error, TokenPair>> {
    const monad = Promise.resultMonad<Error>();
    // Reserved before the hash is read, so that revoking all sessions on a passphrase change also covers a login in progress.
    const reservation = this.#sessionService.reserve();

    return Cat.doT(monad)
      .addM('reservation', reservation)
      .addMWith('account', () => this.#findAccount(email, passphrase))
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
      .addMWith('tokens', ({ account, session }) =>
        this.#authenticationTokenService
          .generate(
            account.getID(),
            account.getName(),
            session.getID(),
            session.getExpiresAt(),
          )
          .then(
            Option.okOr(
              new AccountInternalError('Failed to generate tokens', {
                cause: null,
              }),
            ),
          ),
      )
      .finish(({ tokens }) => tokens);
  }

  async #findAccount(
    email: string,
    passphrase: string,
  ): Promise<Result.Result<Error, Account>> {
    const account = await this.#accountRepository.findByMail(email);
    if (Option.isSome(account)) {
      return Result.ok(Option.unwrap(account));
    }

    const frozen = await this.#frozenAccountRepository.findByMail(email);
    if (Option.isNone(frozen)) {
      return Result.err(
        new AccountNotFoundError('account not found', { cause: null }),
      );
    }
    // Only the owner is told that the account is frozen.
    const isOwner = await this.#passwordEncoder.isMatchPassword(
      passphrase,
      Option.unwrap(frozen).getPassphraseHash() ?? '',
    );
    return Result.err(
      isOwner
        ? new AccountLoginRejectedError('Account is frozen', { cause: null })
        : new AccountAuthenticationFailedError('Password is incorrect', {
            cause: null,
          }),
    );
  }
}

export const authenticateSymbol = Ether.newEtherSymbol<AuthenticateService>();
export const authenticate = Ether.newEther(
  authenticateSymbol,
  (deps) => new AuthenticateService(deps),
  {
    accountRepository: accountRepoSymbol,
    frozenAccountRepository: frozenAccountRepoSymbol,
    authenticationTokenService: authenticateTokenSymbol,
    passwordEncoder: passwordEncoderSymbol,
    sessionService: sessionServiceSymbol,
    clock: clockSymbol,
  },
);
