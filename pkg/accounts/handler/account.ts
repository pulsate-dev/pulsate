import { OpenAPIHono } from '@hono/zod-openapi';
import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import {
  AuthenticateMiddlewareService,
  type AuthMiddlewareVariable,
} from '../../adaptors/authenticateMiddleware.ts';
import { newTurnstileCaptchaValidator } from '../adaptor/captcha/turnstile.ts';
import { captchaMiddleware } from '../adaptor/middileware/captcha.ts';
import { controller } from '../deps.ts';
import {
  CreateAccountRoute,
  FreezeAccountRoute,
  GetAccountFollowerRoute,
  GetAccountFollowingRoute,
  GetAccountRelationshipsRoute,
  GetAccountRoute,
  ResendVerificationEmailRoute,
  UnFreezeAccountRoute,
  UpdateAccountRoute,
  VerifyEmailRoute,
} from '../router.ts';
import { toAccountErrorResponse } from './errors.ts';

const AuthMiddleware = new AuthenticateMiddlewareService();
const CaptchaMiddleware = Ether.runEther(
  Ether.compose(
    newTurnstileCaptchaValidator(process.env.TURNSTILE_SECRET ?? ''),
  )(captchaMiddleware),
);

export const accountHandlers = new OpenAPIHono<{
  Variables: AuthMiddlewareVariable;
}>();

accountHandlers.post('/accounts', CaptchaMiddleware.handle());

accountHandlers.openapi(CreateAccountRoute, async (c) => {
  const res = await controller.createAccount(c.req.valid('json'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

accountHandlers[UpdateAccountRoute.method](
  UpdateAccountRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

accountHandlers.openapi(UpdateAccountRoute, async (c) => {
  const actorName = Option.unwrap(c.get('accountName'));

  const res = await controller.updateAccount(
    actorName,
    c.req.valid('param'),
    c.req.valid('json'),
  );
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

accountHandlers[FreezeAccountRoute.method](
  FreezeAccountRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

accountHandlers.openapi(FreezeAccountRoute, async (c) => {
  const actorName = Option.unwrap(c.get('accountName'));

  const res = await controller.freezeAccount(actorName, c.req.valid('param'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

accountHandlers[UnFreezeAccountRoute.method](
  UnFreezeAccountRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

accountHandlers.openapi(UnFreezeAccountRoute, async (c) => {
  const actorName = Option.unwrap(c.get('accountName'));

  const res = await controller.unFreezeAccount(actorName, c.req.valid('param'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

accountHandlers.openapi(VerifyEmailRoute, async (c) => {
  const res = await controller.verifyEmail(
    c.req.valid('param'),
    c.req.valid('json'),
  );
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

accountHandlers[GetAccountRoute.method](
  GetAccountRoute.path,
  AuthMiddleware.handle({ forceAuthorized: false }),
);

accountHandlers.openapi(GetAccountRoute, async (c) => {
  const params = c.req.valid('param');

  if (params.identifier.includes('@')) {
    const res = await controller.getAccountByName(params);
    if (Result.isErr(res)) {
      return toAccountErrorResponse(c, Result.unwrapErr(res));
    }
    const account = Result.unwrap(res);
    return c.json(
      {
        id: account.id,
        name: account.name,
        nickname: account.nickname,
        bio: account.bio,
        avatar: account.avatar,
        header: account.header,
        followed_count: account.followed_count,
        following_count: account.following_count,
        note_count: account.note_count,
      },
      200,
    );
  }

  const res = await controller.getAccount(params);
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }
  const account = Result.unwrap(res);
  return c.json(
    {
      id: account.id,
      name: account.name,
      nickname: account.nickname,
      bio: account.bio,
      avatar: account.avatar,
      header: account.header,
      followed_count: account.followed_count,
      following_count: account.following_count,
      note_count: account.note_count,
    },
    200,
  );
});

accountHandlers.openapi(ResendVerificationEmailRoute, async (c) => {
  const res = await controller.resendVerificationEmail(c.req.valid('param'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

accountHandlers.openapi(GetAccountFollowingRoute, async (c) => {
  const res = await controller.fetchFollowing(c.req.valid('param'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }
  const unwrap = Result.unwrap(res);
  return c.json(
    unwrap.map((v) => {
      return {
        id: v.id,
        name: v.name,
        nickname: v.nickname,
        bio: v.bio,
        avatar: v.avatar,
        header: v.header,
        followed_count: v.followed_count,
        following_count: v.following_count,
        note_count: v.note_count,
      };
    }),
    200,
  );
});

accountHandlers.openapi(GetAccountFollowerRoute, async (c) => {
  const res = await controller.fetchFollower(c.req.valid('param'));
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }
  const unwrap = Result.unwrap(res);
  return c.json(
    unwrap.map((v) => {
      return {
        id: v.id,
        name: v.name,
        nickname: v.nickname,
        bio: v.bio,
        avatar: v.avatar,
        header: v.header,
        followed_count: v.followed_count,
        following_count: v.following_count,
        note_count: v.note_count,
      };
    }),
    200,
  );
});

accountHandlers[GetAccountRelationshipsRoute.method](
  GetAccountRelationshipsRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);

accountHandlers.openapi(GetAccountRelationshipsRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));

  const res = await controller.getAccountRelationships(
    actorID,
    c.req.valid('param'),
  );
  if (Result.isErr(res)) {
    return toAccountErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(Result.unwrap(res), 200);
});
