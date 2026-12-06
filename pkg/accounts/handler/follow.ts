import { OpenAPIHono } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';
import {
  AuthenticateMiddlewareService,
  type AuthMiddlewareVariable,
} from '../../adaptors/authenticateMiddleware.ts';
import { controller } from '../deps.ts';
import {
  FollowAccountRoute,
  SilenceAccountRoute,
  UnFollowAccountRoute,
  UnSilenceAccountRoute,
} from '../router.ts';
import { toAccountErrorResponse } from './errors.ts';

const AuthMiddleware = new AuthenticateMiddlewareService();

export const followHandlers = new OpenAPIHono<{
  Variables: AuthMiddlewareVariable;
}>();

followHandlers[SilenceAccountRoute.method](
  SilenceAccountRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

followHandlers.openapi(SilenceAccountRoute, async (c) => {
  const actor = Option.unwrap(c.get('accountName'));
  const name = c.req.param('name');
  const res = await controller.silenceAccount(name, actor);
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

followHandlers[UnSilenceAccountRoute.method](
  UnSilenceAccountRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

followHandlers.openapi(UnSilenceAccountRoute, async (c) => {
  const actor = Option.unwrap(c.get('accountName'));
  const name = c.req.param('name');
  const res = await controller.unSilenceAccount(name, actor);
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

followHandlers[FollowAccountRoute.method](
  FollowAccountRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

followHandlers.openapi(FollowAccountRoute, async (c) => {
  const targetName = c.req.param('name');
  const fromName = Option.unwrap(c.get('accountName'));

  const res = await controller.followAccount(fromName, targetName);
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json({}, 201);
});

followHandlers[UnFollowAccountRoute.method](
  UnFollowAccountRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

followHandlers.openapi(UnFollowAccountRoute, async (c) => {
  const targetName = c.req.param('name');
  const fromName = Option.unwrap(c.get('accountName'));

  const res = await controller.unFollowAccount(fromName, targetName);
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});
