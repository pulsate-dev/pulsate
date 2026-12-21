import { OpenAPIHono } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';
import type { AuthMiddlewareVariable } from '../../adaptors/authenticateMiddleware.ts';
import { parseBearerToken } from '../../internal/router/bearerToken.ts';
import { controller } from '../deps.ts';
import { AccountNotFoundError } from '../model/errors.ts';
import { AccountSessionInvalidError } from '../model/session.errors.ts';
import { LoginRoute, RefreshRoute } from '../router.ts';
import { toAccountErrorResponse } from './errors.ts';
import { accountValidationHook } from './validation.ts';

export const authHandlers = new OpenAPIHono<{
  Variables: AuthMiddlewareVariable;
}>({ defaultHook: accountValidationHook });

authHandlers.openapi(LoginRoute, async (c) => {
  const res = await controller.login(c.req.valid('json'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res), {
      400: { FAILED_TO_LOGIN: AccountNotFoundError },
    });
  }

  return c.json(res[1], 200);
});

authHandlers.openapi(RefreshRoute, async (c) => {
  const token = parseBearerToken(c.req.header('Authorization') ?? '');
  if (Option.isNone(token)) {
    return c.json({ error: 'INVALID_TOKEN' as const }, 400);
  }

  const res = await controller.refresh(Option.unwrap(token));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res), {
      400: { INVALID_TOKEN: AccountSessionInvalidError },
    });
  }

  return c.json(Result.unwrap(res), 200);
});
