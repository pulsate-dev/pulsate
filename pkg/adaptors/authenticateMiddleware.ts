import { z } from '@hono/zod-openapi';
import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';

import {
  authenticationTokenService,
  sessionService,
} from '../accounts/deps.ts';
import type { AccountID, AccountName } from '../accounts/model/account.ts';
import { AccountSessionInvalidError } from '../accounts/model/session.errors.ts';
import type { SessionID } from '../accounts/model/session.ts';
import { parseBearerToken } from '../internal/router/bearerToken.ts';

/* eslint-disable-next-line @typescript-eslint/consistent-type-definitions */
export type AuthMiddlewareVariable = {
  /*
   * @description authorization token (JWT, ES256)
   */
  token: string;
  /*
   * @description account id, or none if not authorized
   */
  accountID: Option.Option<AccountID>;
  /*
   * @description account name, or none if not authorized
   */
  accountName: Option.Option<AccountName>;
  /*
   * @description session id (`sid` claim), or none if not authorized
   */
  sessionID: Option.Option<SessionID>;
};

const tokenPayloadSchema = z.object({
  sub: z.string(),
  accountName: z.string(),
  sid: z.string(),
});

export class AuthenticateMiddlewareService {
  private parseToken(
    token: string,
  ): Option.Option<z.infer<typeof tokenPayloadSchema>> {
    const split = token.split('.')[1];
    if (!split) {
      return Option.none();
    }
    const payload = JSON.parse(Buffer.from(split, 'base64').toString('utf-8'));

    const parsed = tokenPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      return Option.none();
    }

    return Option.some({
      sub: parsed.data.sub,
      accountName: parsed.data.accountName,
      sid: parsed.data.sid,
    });
  }

  /**
   *
   * @param {Object} options - Configuration of this middleware.
   * @param {boolean} options.forceAuthorized - Requires an access token oin the request if true, or not.
   * @returns Hono middleware handler object
   */
  handle(options: {
    forceAuthorized: boolean;
  }): MiddlewareHandler<{ Variables: AuthMiddlewareVariable }> {
    return createMiddleware(async (c, next) => {
      const rawToken = c.req.header('Authorization');
      if (!rawToken) {
        if (options.forceAuthorized) {
          return c.json({ error: 'UNAUTHORIZED' }, { status: 401 });
        }
        c.set('accountName', Option.none());
        c.set('accountID', Option.none());
        c.set('sessionID', Option.none());
        return await next();
      }

      const bearerToken = parseBearerToken(rawToken);
      if (Option.isNone(bearerToken)) {
        return c.json({ error: 'UNAUTHORIZED' }, { status: 401 });
      }
      const token = Option.unwrap(bearerToken);
      c.set('token', token);

      const isValidToken = Result.isOk(
        await (await authenticationTokenService).verify(token),
      );
      if (!isValidToken) {
        return c.json({ error: 'UNAUTHORIZED' }, { status: 401 });
      }

      // parseToken assumes a well-formed JWT, so it must run after verification.
      const parsed = this.parseToken(token);
      if (Option.isNone(parsed)) {
        return c.json({ error: 'UNAUTHORIZED' }, { status: 401 });
      }

      const unwrapped = Option.unwrap(parsed);

      // Optional-auth routes are checked too: a revoked session must not be
      // treated as an authenticated (or anonymous) request.
      const session = await sessionService.verify(
        unwrapped.sub as AccountID,
        unwrapped.sid as SessionID,
      );
      if (Result.isErr(session)) {
        const error = Result.unwrapErr(session);
        if (error instanceof AccountSessionInvalidError) {
          return c.json({ error: 'UNAUTHORIZED' }, { status: 401 });
        }
        return c.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
      }

      c.set('accountID', Option.some(unwrapped.sub as AccountID));
      c.set('accountName', Option.some(unwrapped.accountName as AccountName));
      c.set('sessionID', Option.some(unwrapped.sid as SessionID));
      return await next();
    });
  }
}
export const authenticateMiddlewareSymbol =
  Ether.newEtherSymbol<AuthenticateMiddlewareService>();
export const authenticateMiddleware = Ether.newEther(
  authenticateMiddlewareSymbol,
  () => new AuthenticateMiddlewareService(),
);
