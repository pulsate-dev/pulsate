import { OpenAPIHono } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';
import {
  AuthenticateMiddlewareService,
  type AuthMiddlewareVariable,
} from '../../adaptors/authenticateMiddleware.ts';
import { controller } from '../deps.ts';
import type { AccountID } from '../model/account.ts';
import type { SessionID } from '../model/session.ts';
import { RevokeAllSessionsRoute, RevokeSessionRoute } from '../router.ts';
import { toAccountErrorResponse } from './errors.ts';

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

// The middleware guarantees `sid` for authorized requests; this narrows the Option types.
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
    return toAccountErrorResponse(c, Result.unwrapErr(res));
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
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});
