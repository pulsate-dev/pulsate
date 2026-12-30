import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { ChainableCommander, Redis } from 'ioredis';
import {
  type Clock,
  clockSymbol,
  IDSchema,
} from '../../../../internal/id/mod.ts';
import type { AccountID } from '../../../model/account.ts';
import { AccountInternalError } from '../../../model/errors.ts';
import {
  type SessionRepository,
  sessionRepoSymbol,
} from '../../../model/repository.ts';
import { AccountSessionInvalidError } from '../../../model/session.errors.ts';
import type { Session, SessionID } from '../../../model/session.ts';

interface SessionState {
  revokedThrough: Option.Option<SessionID>;
  active: Option.Option<boolean>;
  ttlMs: number;
}

function toSessionInactiveError(): Result.Result<Error, never> {
  return Result.err(new AccountSessionInvalidError('Session is not active'));
}

function invalidStoreState(): Result.Result<Error, never> {
  return Result.err(
    new AccountInternalError('Invalid session store state or command result', {
      cause: null,
    }),
  );
}

function readCommandResults(
  values: [Error | null, unknown][] | null,
  count: number,
): Result.Result<Error, unknown[]> {
  if (!values || values.length !== count) {
    return invalidStoreState();
  }
  const error = values.find(([cause]) => cause !== null)?.[0];
  if (error) {
    return Result.err(
      new AccountInternalError(error.message, { cause: error }),
    );
  }
  return Result.ok(values.map(([, value]) => value));
}

function parseRevokedThrough(
  revokedThrough: unknown,
  ttl: unknown,
): Result.Result<Error, Option.Option<SessionID>> {
  if (revokedThrough === null && ttl === -2) {
    return Result.ok(Option.none());
  }
  const parsed = IDSchema<Session>().safeParse(revokedThrough);
  if (!parsed.success || ttl !== -1) {
    return invalidStoreState();
  }
  return Result.ok(Option.some(parsed.data));
}

export class ValkeySessionRepository implements SessionRepository {
  readonly #createClient: () => Redis;
  readonly #clock: Clock;

  constructor(createClient: () => Redis, clock: Clock) {
    this.#createClient = createClient;
    this.#clock = clock;
  }

  // A fresh connection per call, since WATCH is connection-scoped and must
  // not be shared across concurrent transactions. connectTimeout/commandTimeout
  // are configured on the client itself (see createSessionValkeyClient).
  async #withClient<T>(
    operation: (client: Redis) => Promise<Result.Result<Error, T>>,
  ): Promise<Result.Result<Error, T>> {
    const client = this.#createClient();
    // Command promises report failures without ioredis logging connection URLs.
    client.on('error', () => {});
    try {
      await client.connect();
      return await operation(client);
    } catch (error) {
      return Result.err(
        new AccountInternalError('Unexpected session store failure', {
          cause: error,
        }),
      );
    } finally {
      client.disconnect();
    }
  }

  #accountRevocationKey(accountID: AccountID): string {
    return `auth:{${accountID}}:control`;
  }

  #sessionKey(accountID: AccountID, sessionID: SessionID): string {
    return `auth:{${accountID}}:session:${sessionID}`;
  }

  // Reads under WATCH use a pipeline because EXEC would clear the watched keys.
  async #readSessionState(
    commands: ChainableCommander,
    accountID: AccountID,
    sessionID: SessionID,
  ): Promise<Result.Result<Error, SessionState>> {
    const accountRevocationKey = this.#accountRevocationKey(accountID);
    const sessionKey = this.#sessionKey(accountID, sessionID);
    const result = readCommandResults(
      await commands
        .hget(accountRevocationKey, 'revokedThrough')
        .pttl(accountRevocationKey)
        .get(sessionKey)
        .pttl(sessionKey)
        .exec(),
      4,
    );
    if (Result.isErr(result)) {
      return result;
    }
    const [revokedThrough, revocationKeyTTL, value, ttlMs] =
      Result.unwrap(result);
    const parsed = parseRevokedThrough(revokedThrough, revocationKeyTTL);
    if (Result.isErr(parsed)) {
      return parsed;
    }
    // GET replies null for a missing key and never undefined, so any other
    // value (including undefined) falls through to invalidStoreState below
    // instead of being treated as a missing session.
    if (value === null && ttlMs === -2) {
      return Result.ok({
        revokedThrough: Result.unwrap(parsed),
        active: Option.none(),
        ttlMs,
      });
    }
    const isValid =
      (value === 'true' || value === 'false') &&
      typeof ttlMs === 'number' &&
      Number.isSafeInteger(ttlMs) &&
      ttlMs >= 0;
    if (!isValid) {
      return invalidStoreState();
    }
    return Result.ok({
      revokedThrough: Result.unwrap(parsed),
      active: Option.some(value === 'true'),
      ttlMs,
    });
  }

  #isSessionActive(state: SessionState, sessionID: SessionID): boolean {
    if (Option.isNone(state.revokedThrough)) {
      return false;
    }
    return (
      Option.unwrapOr(false)(state.active) &&
      state.ttlMs > 0 &&
      BigInt(sessionID) > BigInt(Option.unwrap(state.revokedThrough))
    );
  }

  // Watches the given keys and retries the operation up to 3 times while it
  // reports a WATCH conflict (resolves to Option.none()).
  async #transaction(
    keys: readonly string[],
    operation: (
      client: Redis,
    ) => Promise<Result.Result<Error, Option.Option<void>>>,
  ): Promise<Result.Result<Error, void>> {
    return await this.#withClient(async (client) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        await client.watch(...keys);
        const result = await operation(client);
        if (Result.isErr(result)) {
          return result;
        }
        if (Option.isSome(Result.unwrap(result))) {
          return Result.ok(undefined);
        }
      }
      return Result.err(
        new AccountInternalError('Session transaction retry limit reached', {
          cause: null,
        }),
      );
    });
  }

  // Runs commands.exec() and returns None on a WATCH conflict for the caller
  // to retry, or the per-command results for the caller to validate.
  async #exec(
    commands: ChainableCommander,
    count: number,
  ): Promise<Result.Result<Error, Option.Option<unknown[]>>> {
    const executed = await commands.exec();
    if (executed === null) {
      return Result.ok(Option.none());
    }
    const result = readCommandResults(executed, count);
    return Result.isErr(result)
      ? result
      : Result.ok(Option.some(Result.unwrap(result)));
  }

  async create(
    session: Session,
    initialRevokedThrough: SessionID,
  ): Promise<Result.Result<Error, void>> {
    const accountID = session.getAccountID();
    const sessionID = session.getID();
    const accountRevocationKey = this.#accountRevocationKey(accountID);
    const sessionKey = this.#sessionKey(accountID, sessionID);
    return await this.#transaction(
      [accountRevocationKey, sessionKey],
      async (client) => {
        const read = await this.#readSessionState(
          client.pipeline(),
          accountID,
          sessionID,
        );
        if (Result.isErr(read)) {
          return read;
        }
        const state = Result.unwrap(read);
        const revokedThrough = Option.unwrapOr(initialRevokedThrough)(
          state.revokedThrough,
        );
        if (
          BigInt(sessionID) <= BigInt(revokedThrough) ||
          Option.isSome(state.active) ||
          session.isExpired(new Date(Number(this.#clock.now())))
        ) {
          return toSessionInactiveError();
        }

        const initializesControl = Option.isNone(state.revokedThrough);
        const transaction = client.multi();
        if (initializesControl) {
          transaction.hset(
            accountRevocationKey,
            'revokedThrough',
            initialRevokedThrough,
          );
        }
        transaction.set(
          sessionKey,
          'true',
          'PXAT',
          session.getExpiresAt().getTime(),
          'NX',
        );

        const executed = await this.#exec(
          transaction,
          initializesControl ? 2 : 1,
        );
        if (Result.isErr(executed)) {
          return executed;
        }
        const results = Result.unwrap(executed);
        if (Option.isNone(results)) {
          return Result.ok(Option.none());
        }
        const values = Option.unwrap(results);
        const hsetResult = values[0];
        if (initializesControl && hsetResult !== 0 && hsetResult !== 1) {
          return invalidStoreState();
        }
        const setResult = values.at(-1);
        if (setResult !== 'OK') {
          return setResult === null
            ? toSessionInactiveError()
            : invalidStoreState();
        }
        return Result.ok(Option.some(undefined));
      },
    );
  }

  async verify(
    accountID: AccountID,
    sessionID: SessionID,
  ): Promise<Result.Result<Error, void>> {
    return await this.#withClient(async (client) => {
      const result = await this.#readSessionState(
        client.multi(),
        accountID,
        sessionID,
      );
      if (Result.isErr(result)) {
        return result;
      }
      return this.#isSessionActive(Result.unwrap(result), sessionID)
        ? Result.ok(undefined)
        : toSessionInactiveError();
    });
  }

  async revokeSingleSession(
    accountID: AccountID,
    currentSessionID: SessionID,
    targetSessionID: SessionID,
  ): Promise<Result.Result<Error, void>> {
    const accountRevocationKey = this.#accountRevocationKey(accountID);
    const currentSessionKey = this.#sessionKey(accountID, currentSessionID);
    const targetSessionKey = this.#sessionKey(accountID, targetSessionID);
    return await this.#transaction(
      [accountRevocationKey, currentSessionKey, targetSessionKey],
      async (client) => {
        const result = await this.#readSessionState(
          client.pipeline(),
          accountID,
          currentSessionID,
        );
        if (Result.isErr(result)) {
          return result;
        }
        if (!this.#isSessionActive(Result.unwrap(result), currentSessionID)) {
          return toSessionInactiveError();
        }

        // Retain revocation until expiration so a repeated create cannot revive it.
        const executed = await this.#exec(
          client.multi().set(targetSessionKey, 'false', 'KEEPTTL', 'XX'),
          1,
        );
        if (Result.isErr(executed)) {
          return executed;
        }
        const results = Result.unwrap(executed);
        if (Option.isNone(results)) {
          return Result.ok(Option.none());
        }
        // XX leaves the key untouched (null) when the target was never created;
        // that still counts as revoked.
        const [setResult] = Option.unwrap(results);
        if (setResult !== 'OK' && setResult !== null) {
          return invalidStoreState();
        }
        return Result.ok(Option.some(undefined));
      },
    );
  }

  async revokeAccountAllSessions(
    accountID: AccountID,
    currentSessionID: SessionID,
    revokedThrough: SessionID,
  ): Promise<Result.Result<Error, void>> {
    if (BigInt(revokedThrough) <= BigInt(currentSessionID)) {
      return toSessionInactiveError();
    }
    const accountRevocationKey = this.#accountRevocationKey(accountID);
    const currentSessionKey = this.#sessionKey(accountID, currentSessionID);
    return await this.#transaction(
      [accountRevocationKey, currentSessionKey],
      async (client) => {
        const result = await this.#readSessionState(
          client.pipeline(),
          accountID,
          currentSessionID,
        );
        if (Result.isErr(result)) {
          return result;
        }
        if (!this.#isSessionActive(Result.unwrap(result), currentSessionID)) {
          return toSessionInactiveError();
        }

        const executed = await this.#exec(
          client
            .multi()
            .hset(accountRevocationKey, 'revokedThrough', revokedThrough),
          1,
        );
        if (Result.isErr(executed)) {
          return executed;
        }
        const results = Result.unwrap(executed);
        if (Option.isNone(results)) {
          return Result.ok(Option.none());
        }
        // hset returns 1 when the field is new and 0 when it overwrites an
        // existing (smaller, already checked above) boundary.
        const [hsetResult] = Option.unwrap(results);
        if (hsetResult !== 0 && hsetResult !== 1) {
          return invalidStoreState();
        }
        return Result.ok(Option.some(undefined));
      },
    );
  }

  async forceRevokeAccountAllSessions(
    accountID: AccountID,
    revokedThrough: SessionID,
  ): Promise<Result.Result<Error, void>> {
    const accountRevocationKey = this.#accountRevocationKey(accountID);
    return await this.#transaction([accountRevocationKey], async (client) => {
      const read = readCommandResults(
        await client
          .pipeline()
          .hget(accountRevocationKey, 'revokedThrough')
          .pttl(accountRevocationKey)
          .exec(),
        2,
      );
      if (Result.isErr(read)) {
        return read;
      }
      const [value, ttl] = Result.unwrap(read);
      const current = parseRevokedThrough(value, ttl);
      if (Result.isErr(current)) {
        return current;
      }
      // Moving the boundary back would revive sessions revoked by a newer one.
      const isAlreadyRevoked = Option.mapOr(false)(
        (boundary: SessionID) => BigInt(boundary) >= BigInt(revokedThrough),
      )(Result.unwrap(current));
      if (isAlreadyRevoked) {
        return Result.ok(Option.some(undefined));
      }

      // Written even if the account has never logged in, so that a login in progress cannot open a session with an older ID.
      const executed = await this.#exec(
        client
          .multi()
          .hset(accountRevocationKey, 'revokedThrough', revokedThrough),
        1,
      );
      if (Result.isErr(executed)) {
        return executed;
      }
      const results = Result.unwrap(executed);
      if (Option.isNone(results)) {
        return Result.ok(Option.none());
      }
      const [hsetResult] = Option.unwrap(results);
      if (hsetResult !== 0 && hsetResult !== 1) {
        return invalidStoreState();
      }
      return Result.ok(Option.some(undefined));
    });
  }
}

export const valkeySessionRepo = (createClient: () => Redis) =>
  Ether.newEther(
    sessionRepoSymbol,
    ({ clock }) => new ValkeySessionRepository(createClient, clock),
    { clock: clockSymbol },
  );
