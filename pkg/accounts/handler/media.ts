import { OpenAPIHono } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';
import {
  AuthenticateMiddlewareService,
  type AuthMiddlewareVariable,
} from '../../adaptors/authenticateMiddleware.ts';
import { controller } from '../deps.ts';
import {
  SetAccountAvatarRoute,
  SetAccountHeaderRoute,
  UnsetAccountAvatarRoute,
  UnsetAccountHeaderRoute,
} from '../router.ts';
import { toAccountErrorResponse } from './errors.ts';
import { accountValidationHook } from './validation.ts';

const AuthMiddleware = new AuthenticateMiddlewareService();

export const mediaHandlers = new OpenAPIHono<{
  Variables: AuthMiddlewareVariable;
}>({ defaultHook: accountValidationHook });

mediaHandlers[SetAccountAvatarRoute.method](
  SetAccountAvatarRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

mediaHandlers.openapi(SetAccountAvatarRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));

  const res = await controller.setAvatar(
    actorID,
    c.req.valid('param'),
    c.req.valid('json'),
  );
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

mediaHandlers[UnsetAccountAvatarRoute.method](
  UnsetAccountAvatarRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

mediaHandlers.openapi(UnsetAccountAvatarRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));

  const res = await controller.unsetAvatar(actorID, c.req.valid('param'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

mediaHandlers[SetAccountHeaderRoute.method](
  SetAccountHeaderRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

mediaHandlers.openapi(SetAccountHeaderRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));

  const res = await controller.setHeader(
    actorID,
    c.req.valid('param'),
    c.req.valid('json'),
  );
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

mediaHandlers[UnsetAccountHeaderRoute.method](
  UnsetAccountHeaderRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

mediaHandlers.openapi(UnsetAccountHeaderRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));

  const res = await controller.unsetHeader(actorID, c.req.valid('param'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});
