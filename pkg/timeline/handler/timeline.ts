import { OpenAPIHono } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';
import type { AuthMiddlewareVariable } from '../../adaptors/authenticateMiddleware.ts';
import { principalFromAccountID } from '../../internal/policy/principal.ts';
import { AuthMiddleware, controller } from '../deps.ts';
import {
  AppendListMemberRoute,
  CreateListRoute,
  DeleteListMemberRoute,
  DeleteListRoute,
  EditListRoute,
  FetchListRoute,
  GetAccountTimelineRoute,
  GetBookmarkTimelineRoute,
  GetConversationRoute,
  GetHomeTimelineRoute,
  GetListMemberRoute,
  GetListTimelineRoute,
  GetPublicTimelineRoute,
} from '../router.ts';
import { toTimelineErrorResponse } from './errors.ts';

export const timeline = new OpenAPIHono<{
  Variables: AuthMiddlewareVariable;
}>().doc31('/timeline/doc.json', {
  openapi: '3.1.0',
  info: {
    title: 'Timeline API',
    version: '0.1.0',
  },
});
timeline.openAPIRegistry.registerComponent('securitySchemes', 'Bearer', {
  type: 'http',
  scheme: 'bearer',
});

timeline[GetHomeTimelineRoute.method](
  GetHomeTimelineRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(GetHomeTimelineRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));
  const res = await controller.getHomeTimeline(actorID, c.req.valid('query'));
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(Result.unwrap(res), 200);
});

timeline[GetAccountTimelineRoute.method](
  GetAccountTimelineRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(GetAccountTimelineRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));

  const res = await controller.getAccountTimeline(
    actorID,
    c.req.valid('param'),
    c.req.valid('query'),
  );
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

timeline[GetListTimelineRoute.method](
  GetListTimelineRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(GetListTimelineRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));
  const res = await controller.getListTimeline(
    actorID,
    c.req.valid('param'),
    c.req.valid('query'),
  );
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

timeline[CreateListRoute.method](
  CreateListRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(CreateListRoute, async (c) => {
  const ownerID = Option.unwrap(c.get('accountID'));

  const res = await controller.createList(ownerID, c.req.valid('json'));
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

timeline[EditListRoute.method](
  EditListRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(EditListRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));
  const res = await controller.editList(
    actorID,
    c.req.valid('param'),
    c.req.valid('json'),
  );

  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  const list = Result.unwrap(res);

  return c.json(list, 200);
});

timeline[FetchListRoute.method](
  FetchListRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(FetchListRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));
  const res = await controller.fetchList(actorID, c.req.valid('param'));
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(Result.unwrap(res), 200);
});

timeline[DeleteListRoute.method](
  DeleteListRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(DeleteListRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));
  const res = await controller.deleteList(actorID, c.req.valid('param'));
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(undefined, { status: 204 });
});

timeline[GetListMemberRoute.method](
  GetListMemberRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(GetListMemberRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));
  const res = await controller.getListMembers(actorID, c.req.valid('param'));
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  const unwrapped = Result.unwrap(res);
  return c.json(unwrapped, 200);
});

timeline[AppendListMemberRoute.method](
  AppendListMemberRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(AppendListMemberRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));

  const res = await controller.appendListMember(
    actorID,
    c.req.valid('param'),
    c.req.valid('json'),
  );
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }
  return new Response(undefined, { status: 204 });
});

timeline[DeleteListMemberRoute.method](
  DeleteListMemberRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(DeleteListMemberRoute, async (c) => {
  const actorID = Option.unwrap(c.get('accountID'));

  const res = await controller.removeListMember(
    actorID,
    c.req.valid('param'),
    c.req.valid('json'),
  );
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }
  return new Response(undefined, { status: 204 });
});

timeline[GetBookmarkTimelineRoute.method](
  GetBookmarkTimelineRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(GetBookmarkTimelineRoute, async (c) => {
  const accountID = Option.unwrap(c.get('accountID'));
  const res = await controller.getBookmarkTimeline(
    accountID,
    c.req.valid('query'),
  );
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

timeline[GetConversationRoute.method](
  GetConversationRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
timeline.openapi(GetConversationRoute, async (c) => {
  const accountID = Option.unwrap(c.get('accountID'));
  const res = await controller.getConversations(accountID);
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

timeline[GetPublicTimelineRoute.method](
  GetPublicTimelineRoute.path,
  AuthMiddleware.handle({ forceAuthorized: false }),
);
timeline.openapi(GetPublicTimelineRoute, async (c) => {
  const principal = principalFromAccountID(c.get('accountID'));
  const res = await controller.getPublicTimeline(
    principal,
    c.req.valid('query'),
  );
  if (Result.isErr(res)) {
    return toTimelineErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(Result.unwrap(res), 200);
});
