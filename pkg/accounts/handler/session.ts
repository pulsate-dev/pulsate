import { OpenAPIHono } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';
import {
  AuthenticateMiddlewareService,
  type AuthMiddlewareVariable,
} from '../../adaptors/authenticateMiddleware.ts';
import { accountModuleLogger } from '../adaptor/logger.ts';
import { controller } from '../deps.ts';
import type { AccountID } from '../model/account.ts';
import { AccountSessionInvalidError } from '../model/session.errors.ts';
import type { SessionID } from '../model/session.ts';
import { RevokeAllSessionsRoute, RevokeSessionRoute } from '../router.ts';

const AuthMiddleware = new AuthenticateMiddlewareService();

export const sessionHandlers = new OpenAPIHono<{
  Variables: AuthMiddlewareVariable;
}>();

sessionHandlers[RevokeSessionRoute.method](
  RevokeSessionRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
sessionHandlers[RevokeAllSessionsRoute.method](
  RevokeAllSessionsRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

// Tokens issued before sessions existed carry no `sid`, so they cannot name a current session.
const currentSession = (
  accountID: Option.Option<string>,
  sessionID: Option.Option<string>,
): Option.Option<{ accountID: AccountID; sessionID: SessionID }> => {
  if (Option.isNone(accountID) || Option.isNone(sessionID)) {
    return Option.none();
  }
  return Option.some({
    accountID: Option.unwrap(accountID) as AccountID,
    sessionID: Option.unwrap(sessionID) as SessionID,
  });
};

sessionHandlers.openapi(RevokeSessionRoute, async (c) => {
  const current = currentSession(c.get('accountID'), c.get('sessionID'));
  if (Option.isNone(current)) {
    return c.json({ error: 'UNAUTHORIZED' as const }, 401);
  }
  const { accountID, sessionID } = Option.unwrap(current);
  const { sid } = c.req.valid('param');

  const res = await controller.revokeSession(
    accountID,
    sessionID,
    sid as SessionID,
  );
  if (Result.isErr(res)) {
    const error = Result.unwrapErr(res);
    accountModuleLogger.warn(error);
    if (error instanceof AccountSessionInvalidError) {
      return c.json({ error: 'UNAUTHORIZED' as const }, 401);
    }
    accountModuleLogger.error('Uncaught error', error);
    return c.json({ error: 'INTERNAL_ERROR' as const }, 500);
  }

  return new Response(null, { status: 204 });
});

sessionHandlers.openapi(RevokeAllSessionsRoute, async (c) => {
  const current = currentSession(c.get('accountID'), c.get('sessionID'));
  if (Option.isNone(current)) {
    return c.json({ error: 'UNAUTHORIZED' as const }, 401);
  }
  const { accountID, sessionID } = Option.unwrap(current);

  const res = await controller.revokeAllSessions(accountID, sessionID);
  if (Result.isErr(res)) {
    const error = Result.unwrapErr(res);
    accountModuleLogger.warn(error);
    if (error instanceof AccountSessionInvalidError) {
      return c.json({ error: 'UNAUTHORIZED' as const }, 401);
    }
    accountModuleLogger.error('Uncaught error', error);
    return c.json({ error: 'INTERNAL_ERROR' as const }, 500);
  }

  return new Response(null, { status: 204 });
});
