import { Ether, Option, type Promise, Result } from '@mikuroxina/mini-fn';
import * as jose from 'jose';

import { type Clock, clockSymbol } from '../../internal/id/mod.ts';
import {
  AccountAuthenticationTokenExpiredError,
  AccountAuthenticationTokenInvalidError,
} from '../model/errors.ts';

declare const authenticationTokenNominal: unique symbol;
export type AuthenticationToken = string & {
  [authenticationTokenNominal]: unknown;
};

export interface TokenSession {
  accountID: string;
  sessionID: string;
}

const invalidToken = (message: string): Result.Result<Error, never> =>
  Result.err(
    new AccountAuthenticationTokenInvalidError(message, { cause: null }),
  );

// Note: 900s = 15min. An access token never outlives its session.
const accessTokenExpiration = (
  issuedAt: number,
  sessionExpiresAt: number,
): number => Math.min(issuedAt + 60 * 15, sessionExpiresAt);

const decodeClaims = (token: string): Option.Option<TokenSession> => {
  const { sub, sid } = jose.decodeJwt(token);
  if (typeof sub !== 'string' || typeof sid !== 'string') {
    return Option.none();
  }
  return Option.some({ accountID: sub, sessionID: sid });
};

export class AuthenticationTokenService {
  readonly #privateKey: CryptoKey;
  readonly #publicKey: CryptoKey;
  readonly #clock: Clock;

  static async new(clock: Clock) {
    // generate ECDSA P-256 Private/Public Key (For JWT alg: "ES256")
    // cf. https://datatracker.ietf.org/doc/html/rfc7518#section-3.1
    const { privateKey, publicKey } = (await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    return new AuthenticationTokenService(privateKey, publicKey, clock);
  }

  private constructor(
    privateKey: CryptoKey,
    publicKey: CryptoKey,
    clock: Clock,
  ) {
    this.#privateKey = privateKey;
    this.#publicKey = publicKey;
    this.#clock = clock;
  }

  public async generate(
    subject: string,
    accountName: string,
    sessionID: string,
    sessionExpiresAt: Date,
  ): Promise<Option.Option<AuthenticationToken>> {
    const currentTime = this.#clock.now();

    // The refresh token lives exactly as long as the session so that renewal
    // can never outlive the session stored in Valkey.
    const refreshToken = await new jose.SignJWT({
      accountName: accountName,
      sid: sessionID,
    })
      .setProtectedHeader({ alg: 'ES256' })
      .setIssuedAt(Number(currentTime / 1000n))
      .setSubject(subject)
      .setExpirationTime(Math.floor(sessionExpiresAt.getTime() / 1000))
      .sign(this.#privateKey);

    const authToken = await new jose.SignJWT({
      accountName: accountName,
      sid: sessionID,
      refreshToken,
    })
      .setProtectedHeader({ alg: 'ES256' })
      .setIssuedAt(Number(currentTime / 1000n))
      .setSubject(subject)
      .setExpirationTime(
        accessTokenExpiration(
          Number(currentTime / 1000n),
          Math.floor(sessionExpiresAt.getTime() / 1000),
        ),
      )
      .sign(this.#privateKey);

    return Option.some(authToken as AuthenticationToken);
  }

  /**
   * Verify both the access token and its embedded refresh token, and check
   * that they belong to the same account and session.
   */
  public async inspect(
    token: AuthenticationToken,
  ): Promise<Result.Result<Error, TokenSession>> {
    const authTokenVerifyRes = await this.verify(token);
    if (Result.isErr(authTokenVerifyRes)) {
      return authTokenVerifyRes;
    }
    const authClaims = decodeClaims(token);
    if (Option.isNone(authClaims)) {
      return invalidToken('Token claims are invalid');
    }
    const auth = Option.unwrap(authClaims);

    const refreshToken = jose.decodeJwt(token).refreshToken;
    if (typeof refreshToken !== 'string') {
      return invalidToken('Refresh token is missing');
    }
    const refreshTokenVerifyRes = await this.verify(refreshToken);
    if (Result.isErr(refreshTokenVerifyRes)) {
      return refreshTokenVerifyRes;
    }
    const refreshClaims = decodeClaims(refreshToken);
    if (Option.isNone(refreshClaims)) {
      return invalidToken('Refresh token claims are invalid');
    }
    const refresh = Option.unwrap(refreshClaims);

    if (
      auth.accountID !== refresh.accountID ||
      auth.sessionID !== refresh.sessionID
    ) {
      return invalidToken('Tokens belong to different sessions');
    }
    return Result.ok(auth);
  }

  public async renewAuthToken(
    token: AuthenticationToken,
  ): Promise<Result.Result<Error, AuthenticationToken>> {
    const inspected = await this.inspect(token);
    if (Result.isErr(inspected)) {
      return inspected;
    }
    const { accountID, sessionID } = Result.unwrap(inspected);
    const { refreshToken, accountName } = jose.decodeJwt(token);
    // inspect() guarantees the refresh token is a verified JWT with an exp.
    const sessionExpiresAt = jose.decodeJwt(refreshToken as string).exp ?? 0;

    const currentTime = this.#clock.now();

    const authToken = (await new jose.SignJWT({
      accountName,
      sid: sessionID,
      refreshToken,
    })
      .setProtectedHeader({ alg: 'ES256' })
      .setIssuedAt(Number(currentTime / 1000n))
      .setSubject(accountID)
      .setExpirationTime(
        accessTokenExpiration(Number(currentTime / 1000n), sessionExpiresAt),
      )
      .sign(this.#privateKey)) as AuthenticationToken;

    return Result.ok(authToken);
  }

  public async verify(token: string): Promise<Result.Result<Error, void>> {
    try {
      await jose.jwtVerify(token, this.#publicKey, { algorithms: ['ES256'] });
      return Result.ok(undefined);
    } catch (e) {
      if (e instanceof jose.errors.JWTExpired) {
        return Result.err(
          new AccountAuthenticationTokenExpiredError('Token is expired', {
            cause: e,
          }),
        );
      }
      // Every other error jose raises is caused by the given token.
      if (e instanceof jose.errors.JOSEError) {
        return Result.err(
          new AccountAuthenticationTokenInvalidError('Token is invalid', {
            cause: e,
          }),
        );
      }

      return Result.err(e as Error);
    }
  }
}

export const authenticateTokenSymbol =
  Ether.newEtherSymbol<AuthenticationTokenService>();
export const authenticateToken = Ether.newEtherT<Promise.PromiseHkt>()(
  authenticateTokenSymbol,
  ({ clock }) => AuthenticationTokenService.new(clock),
  {
    clock: clockSymbol,
  },
);
