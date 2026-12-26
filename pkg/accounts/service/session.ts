import { Cat, Ether, Promise, Result } from '@mikuroxina/mini-fn';
import {
  type Clock,
  clockSymbol,
  type SnowflakeIDGenerator,
  snowflakeIDGeneratorSymbol,
} from '../../internal/id/mod.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { AccountID } from '../model/account.ts';
import {
  type SessionRepository,
  sessionRepoSymbol,
} from '../model/repository.ts';
import { Session, type SessionID } from '../model/session.ts';
import { SessionAction, SessionPolicy } from '../policy/sessionPolicy.ts';

export interface SessionReservation {
  sessionID: SessionID;
  // Generated before the session ID, so that the first session of an account
  // is newer than the boundary it initializes.
  initialRevokedThrough: SessionID;
}

export class SessionService {
  readonly #repository: SessionRepository;
  readonly #generator: SnowflakeIDGenerator;
  readonly #clock: Clock;

  constructor(
    repository: SessionRepository,
    generator: SnowflakeIDGenerator,
    clock: Clock,
  ) {
    this.#repository = repository;
    this.#generator = generator;
    this.#clock = clock;
  }

  /**
   * Call before reading the credentials to verify. If all sessions are revoked
   * in the meantime (e.g. the passphrase is changed), the reserved ID is older
   * than the revocation, so the session never becomes active.
   */
  async reserve(): Promise<Result.Result<Error, SessionReservation>> {
    return await Cat.doT(Promise.resultMonad<Error>())
      .addM(
        'initialRevokedThrough',
        Promise.resolve(this.#generator.generate<Session>()),
      )
      .addMWith('sessionID', () =>
        Promise.resolve(this.#generator.generate<Session>()),
      )
      .finish(({ sessionID, initialRevokedThrough }) => ({
        sessionID,
        initialRevokedThrough,
      }));
  }

  /** Call only after password verification succeeds. */
  async create(
    { sessionID, initialRevokedThrough }: SessionReservation,
    accountID: AccountID,
    expiresAt: Date,
  ): Promise<Result.Result<Error, Session>> {
    const monad = Promise.resultMonad<Error>();
    const expiration = new Date(expiresAt);

    return await Cat.doT(monad)
      .addM(
        'session',
        Promise.resolve(
          Session.new(
            sessionID,
            accountID,
            expiration,
            new Date(Number(this.#clock.now())),
          ),
        ),
      )
      .runWith(({ session }) =>
        this.#repository
          .create(session, initialRevokedThrough)
          .then(Result.map(() => [])),
      )
      .finish(({ session }) => session);
  }

  async verify(
    accountID: AccountID,
    sessionID: SessionID,
  ): Promise<Result.Result<Error, void>> {
    return await this.#repository.verify(accountID, sessionID);
  }

  async revokeSingleSession(
    principal: Principal<AccountID>,
    accountID: AccountID,
    currentSessionID: SessionID,
    targetSessionID: SessionID,
  ): Promise<Result.Result<Error, void>> {
    const authorized = SessionPolicy.authorize(
      principal,
      SessionAction.revoke,
      accountID,
      {},
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    return await this.#repository.revokeSingleSession(
      accountID,
      currentSessionID,
      targetSessionID,
    );
  }

  async revokeAccountAllSessions(
    principal: Principal<AccountID>,
    accountID: AccountID,
    currentSessionID: SessionID,
  ): Promise<Result.Result<Error, void>> {
    const authorized = SessionPolicy.authorize(
      principal,
      SessionAction.revokeAll,
      accountID,
      {},
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    const monad = Promise.resultMonad<Error>();

    return await Cat.doT(monad)
      .addM(
        'revokedThrough',
        Promise.resolve(this.#generator.generate<Session>()),
      )
      .runWith(({ revokedThrough }) =>
        this.#repository
          .revokeAccountAllSessions(accountID, currentSessionID, revokedThrough)
          .then(Result.map(() => [])),
      )
      .finish(() => undefined);
  }

  /**
   * Revokes all sessions including the caller's own, without requiring it to be active.
   * For operations that have verified the credentials again.
   */
  async forceRevokeAccountAllSessions(
    principal: Principal<AccountID>,
    accountID: AccountID,
  ): Promise<Result.Result<Error, void>> {
    const authorized = SessionPolicy.authorize(
      principal,
      SessionAction.revokeAll,
      accountID,
      {},
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    return await Cat.doT(Promise.resultMonad<Error>())
      .addM(
        'revokedThrough',
        Promise.resolve(this.#generator.generate<Session>()),
      )
      .runWith(({ revokedThrough }) =>
        this.#repository
          .forceRevokeAccountAllSessions(accountID, revokedThrough)
          .then(Result.map(() => [])),
      )
      .finish(() => undefined);
  }
}

export const sessionServiceSymbol = Ether.newEtherSymbol<SessionService>();
export const sessionService = Ether.newEther(
  sessionServiceSymbol,
  ({ repository, generator, clock }) =>
    new SessionService(repository, generator, clock),
  {
    repository: sessionRepoSymbol,
    generator: snowflakeIDGeneratorSymbol,
    clock: clockSymbol,
  },
);
