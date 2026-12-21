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
import { accountValidationHook } from './validation.ts';

const AuthMiddleware = new AuthenticateMiddlewareService();

export const sessionHandlers = new OpenAPIHono<{
  Variables: AuthMiddlewareVariable;
}>({ defaultHook: accountValidationHook });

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
  accountID: Option.Option<AccountID>,
  sessionID: Option.Option<SessionID>,
): Option.Option<{ accountID: AccountID; sessionID: SessionID }> => {
  if (Option.isNone(accountID) || Option.isNone(sessionID)) {
    return Option.none();
  }
  return Option.some({
    accountID: Option.unwrap(accountID),
    sessionID: Option.unwrap(sessionID),
  });
};

sessionHandlers.openapi(RevokeSessionRoute, async (c) => {
  const current = currentSession(c.get('accountID'), c.get('sessionID'));
  if (Option.isNone(current)) {
    return c.json({ error: 'UNAUTHORIZED' as const }, 401);
  }

  const res = await controller.revokeSession(
    Option.unwrap(current),
    c.req.valid('param'),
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

  const res = await controller.revokeAllSessions(Option.unwrap(current));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});
