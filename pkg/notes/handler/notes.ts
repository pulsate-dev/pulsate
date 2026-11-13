import { OpenAPIHono } from '@hono/zod-openapi';
import { Option, Result } from '@mikuroxina/mini-fn';

import {
  AuthenticateMiddlewareService,
  type AuthMiddlewareVariable,
} from '../../adaptors/authenticateMiddleware.ts';
import { principalFromAccountID } from '../../internal/policy/principal.ts';
import {
  bookmarkController,
  noteController,
  reactionController,
} from '../deps.ts';
import {
  CreateBookmarkRoute,
  CreateNoteRoute,
  CreateReactionRoute,
  DeleteBookmarkRoute,
  DeleteReactionRoute,
  GetNoteRoute,
  RenoteRoute,
} from '../router.ts';
import { toNoteErrorResponse } from './errors.ts';

const AuthMiddleware = new AuthenticateMiddlewareService();

export const noteHandlers = new OpenAPIHono<{
  Variables: AuthMiddlewareVariable;
}>();

noteHandlers.openAPIRegistry.registerComponent('securitySchemes', 'Bearer', {
  type: 'http',
  scheme: 'bearer',
});
noteHandlers.doc31('/notes/doc.json', {
  openapi: '3.1.0',
  info: {
    title: 'Notes API',
    version: '0.1.0',
  },
});

noteHandlers[CreateNoteRoute.method](
  CreateNoteRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
noteHandlers.openapi(CreateNoteRoute, async (c) => {
  const accountID = Option.unwrap(c.get('accountID'));

  const res = await noteController.createNote(accountID, c.req.valid('json'));
  if (Result.isErr(res)) {
    return toNoteErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

noteHandlers[GetNoteRoute.method](
  GetNoteRoute.path,
  AuthMiddleware.handle({ forceAuthorized: false }),
);
noteHandlers.openapi(GetNoteRoute, async (c) => {
  // NOTE: Invalid tokens are rejected by the middleware, so a missing account ID here means an anonymous request.
  const principal = principalFromAccountID(c.get('accountID'));

  const res = await noteController.getNoteByID(principal, c.req.valid('param'));
  if (Result.isErr(res)) {
    return toNoteErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

noteHandlers[RenoteRoute.method](
  RenoteRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
noteHandlers.openapi(RenoteRoute, async (c) => {
  const authorID = Option.unwrap(c.get('accountID'));

  const res = await noteController.renote(
    authorID,
    c.req.valid('param'),
    c.req.valid('json'),
  );

  if (Result.isErr(res)) {
    return toNoteErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

noteHandlers[CreateReactionRoute.method](
  CreateReactionRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
noteHandlers.openapi(CreateReactionRoute, async (c) => {
  const accountID = Option.unwrap(c.get('accountID'));

  const res = await reactionController.create(
    accountID,
    c.req.valid('param'),
    c.req.valid('json'),
  );
  if (Result.isErr(res)) {
    return toNoteErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(Result.unwrap(res), 200);
});

noteHandlers[DeleteReactionRoute.method](
  DeleteReactionRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
noteHandlers.openapi(DeleteReactionRoute, async (c) => {
  const accountID = Option.unwrap(c.get('accountID'));

  const res = await reactionController.delete(accountID, c.req.valid('param'));

  if (Result.isErr(res)) {
    return toNoteErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});

noteHandlers[CreateBookmarkRoute.method](
  CreateBookmarkRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
noteHandlers.openapi(CreateBookmarkRoute, async (c) => {
  const accountID = Option.unwrap(c.get('accountID'));

  const res = await bookmarkController.createBookmark(
    accountID,
    c.req.valid('param'),
  );

  if (Result.isErr(res)) {
    return toNoteErrorResponse(c, Result.unwrapErr(res));
  }

  return c.json(res[1], 200);
});

noteHandlers[DeleteBookmarkRoute.method](
  DeleteBookmarkRoute.path,
  AuthMiddleware.handle({ forceAuthorized: true }),
);
noteHandlers.openapi(DeleteBookmarkRoute, async (c) => {
  const accountID = Option.unwrap(c.get('accountID'));

  const res = await bookmarkController.deleteBookmark(
    accountID,
    c.req.valid('param'),
  );

  if (Result.isErr(res)) {
    return toNoteErrorResponse(c, Result.unwrapErr(res));
  }

  return new Response(null, { status: 204 });
});
