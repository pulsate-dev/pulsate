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
  const actorName = Option.unwrap(c.get('accountName'));
  const res = await controller.silenceAccount(actorName, c.req.valid('param'));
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
  const actorName = Option.unwrap(c.get('accountName'));
  const res = await controller.unSilenceAccount(
    actorName,
    c.req.valid('param'),
  );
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
  const actorName = Option.unwrap(c.get('accountName'));

  const res = await controller.followAccount(actorName, c.req.valid('param'));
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
  const actorName = Option.unwrap(c.get('accountName'));

  const res = await controller.unFollowAccount(actorName, c.req.valid('param'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});
