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

declare const refreshTokenNominal: unique symbol;
export type RefreshToken = string & {
  [refreshTokenNominal]: unknown;
};

export interface TokenPair {
  accessToken: AuthenticationToken;
  refreshToken: RefreshToken;
}

export interface TokenSession {
  accountID: string;
  sessionID: string;
}

// Both tokens are signed with the same key and carry the same claims, so the
// `typ` header is what keeps one from being accepted in place of the other.
const ACCESS_TOKEN_TYPE = 'at+jwt';
const REFRESH_TOKEN_TYPE = 'rt+jwt';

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
  ): Promise<Option.Option<TokenPair>> {
    const sessionExpiration = Math.floor(sessionExpiresAt.getTime() / 1000);

    // The refresh token lives exactly as long as the session so that renewal
    // can never outlive the session stored in Valkey.
    const refreshToken = (await new jose.SignJWT({
      accountName: accountName,
      sid: sessionID,
    })
      .setProtectedHeader({ alg: 'ES256', typ: REFRESH_TOKEN_TYPE })
      .setIssuedAt(Number(this.#clock.now() / 1000n))
      .setSubject(subject)
      .setExpirationTime(sessionExpiration)
      .sign(this.#privateKey)) as RefreshToken;

    const accessToken = await this.#signAccessToken(
      subject,
      accountName,
      sessionID,
      sessionExpiration,
    );

    return Option.some({ accessToken, refreshToken });
  }

  public async inspect(
    token: RefreshToken,
  ): Promise<Result.Result<Error, TokenSession>> {
    const verified = await this.#verifyAs(token, REFRESH_TOKEN_TYPE);
    if (Result.isErr(verified)) {
      return verified;
    }
    const claims = decodeClaims(token);
    if (Option.isNone(claims)) {
      return invalidToken('Refresh token claims are invalid');
    }
    return Result.ok(Option.unwrap(claims));
  }

  public async renewAuthToken(
    token: RefreshToken,
  ): Promise<Result.Result<Error, AuthenticationToken>> {
    const inspected = await this.inspect(token);
    if (Result.isErr(inspected)) {
      return inspected;
    }
    const { accountID, sessionID } = Result.unwrap(inspected);
    const { accountName, exp } = jose.decodeJwt(token);
    if (typeof accountName !== 'string' || exp === undefined) {
      return invalidToken('Refresh token claims are invalid');
    }

    return Result.ok(
      await this.#signAccessToken(accountID, accountName, sessionID, exp),
    );
  }

  public async verify(token: string): Promise<Result.Result<Error, void>> {
    return this.#verifyAs(token, ACCESS_TOKEN_TYPE);
  }

  async #signAccessToken(
    subject: string,
    accountName: string,
    sessionID: string,
    sessionExpiration: number,
  ): Promise<AuthenticationToken> {
    const issuedAt = Number(this.#clock.now() / 1000n);

    return (await new jose.SignJWT({
      accountName: accountName,
      sid: sessionID,
    })
      .setProtectedHeader({ alg: 'ES256', typ: ACCESS_TOKEN_TYPE })
      .setIssuedAt(issuedAt)
      .setSubject(subject)
      .setExpirationTime(accessTokenExpiration(issuedAt, sessionExpiration))
      .sign(this.#privateKey)) as AuthenticationToken;
  }

  async #verifyAs(
    token: string,
    typ: string,
  ): Promise<Result.Result<Error, void>> {
    try {
      await jose.jwtVerify(token, this.#publicKey, {
        algorithms: ['ES256'],
        typ,
      });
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
