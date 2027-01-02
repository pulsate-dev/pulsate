import { createRoute, z } from '@hono/zod-openapi';
import { AccountNotFound } from '../accounts/adaptor/presenter/errors.ts';
import {
  bearerAuth,
  errorResponse,
  internalErrorResponse,
  jsonBody,
  noContentResponse,
  okResponse,
} from '../internal/router/helper.ts';
import {
  AlreadyMember,
  ConflictingCursors,
  ListNotFound,
  NoPermission,
  NothingLeft,
  TimelineInternalError,
  TitleTooLong,
  TooManyMembers,
  YouAreBlocked,
} from './adaptor/presenter/errors.ts';
import {
  AccountTimelineParamsSchema,
  CreateListRequestSchema,
  CreateListResponseSchema,
  EditListRequestSchema,
  EditListResponseSchema,
  FetchListResponseSchema,
  GetAccountTimelineResponseSchema,
  GetConversationsResponseSchema,
  GetHomeTimelineResponseSchema,
  GetListMemberResponseSchema,
  GetListTimelineResponseSchema,
  GetPublicTimelineResponseSchema,
  ListIDParamsSchema,
  ListMemberRequestSchema,
  TimelineFilterQuerySchema,
} from './adaptor/validator/timeline.ts';

const timelineInternalErrorSchema = z.object({ error: TimelineInternalError });
const timelineInternalErrorSchemaWithDesc = z
  .object({ error: TimelineInternalError })
  .openapi({ description: 'Internal server error' });

export const GetHomeTimelineRoute = createRoute({
  method: 'get',
  tags: ['timeline'],
  path: '/v0/timeline/home',
  request: {
    query: TimelineFilterQuerySchema,
  },
  responses: {
    200: okResponse(GetHomeTimelineResponseSchema),
    404: errorResponse('Nothing left', NothingLeft),
    400: errorResponse('Conflicting cursors', ConflictingCursors),
    500: internalErrorResponse(timelineInternalErrorSchema, 'Internal error'),
  },
});

export const GetPublicTimelineRoute = createRoute({
  method: 'get',
  tags: ['timeline'],
  path: '/v0/timeline/public',
  request: {
    query: TimelineFilterQuerySchema,
  },
  responses: {
    200: okResponse(GetPublicTimelineResponseSchema),
    404: errorResponse('Nothing left', NothingLeft),
    400: errorResponse('Conflicting cursors', ConflictingCursors),
    500: internalErrorResponse(timelineInternalErrorSchema, 'Internal error'),
  },
});

export const GetAccountTimelineRoute = createRoute({
  method: 'get',
  tags: ['timeline'],
  path: '/v0/timeline/accounts/:id',
  request: {
    params: AccountTimelineParamsSchema,
    query: TimelineFilterQuerySchema,
  },
  responses: {
    200: okResponse(GetAccountTimelineResponseSchema),
    403: errorResponse('You are blocked by specified account', YouAreBlocked),
    404: {
      description: 'Account not found',
      content: {
        'application/json': {
          schema: z
            .object({
              error: z.union([AccountNotFound, NothingLeft]).openapi({
                description: 'Error codes',
                example: 'ACCOUNT_NOT_FOUND',
              }),
            })
            .openapi({
              description: 'Account not found',
            }),
        },
      },
    },
    400: errorResponse('Conflicting cursors', ConflictingCursors),
    500: internalErrorResponse(
      timelineInternalErrorSchemaWithDesc,
      'Internal error',
    ),
  },
});

export const GetListTimelineRoute = createRoute({
  method: 'get',
  tags: ['timeline'],
  path: '/v0/lists/:id/notes',
  request: {
    params: ListIDParamsSchema,
    query: TimelineFilterQuerySchema,
  },
  responses: {
    200: okResponse(GetListTimelineResponseSchema),
    404: {
      description: 'List not found',
      content: {
        'application/json': {
          schema: z.object({
            error: z.union([NothingLeft, ListNotFound]).openapi({
              description: 'Error codes',
              example: 'LIST_NOT_FOUND',
            }),
          }),
        },
      },
    },
    400: errorResponse('Conflicting cursors', ConflictingCursors),
    500: internalErrorResponse(
      timelineInternalErrorSchemaWithDesc,
      'Internal error',
    ),
  },
});

export const CreateListRoute = createRoute({
  method: 'post',
  tags: ['timeline'],
  path: '/v0/lists',
  security: bearerAuth(),
  request: {
    body: jsonBody(CreateListRequestSchema),
  },
  responses: {
    200: okResponse(CreateListResponseSchema),
    400: errorResponse('Bad request', TitleTooLong, 'List title too long'),
    403: errorResponse(
      'You do not have permission to create a list',
      NoPermission,
    ),
    500: internalErrorResponse(
      timelineInternalErrorSchemaWithDesc,
      'Internal error',
    ),
  },
});

export const EditListRoute = createRoute({
  method: 'patch',
  tags: ['timeline'],
  path: '/v0/lists/:id',
  security: bearerAuth(),
  request: {
    params: ListIDParamsSchema,
    body: jsonBody(EditListRequestSchema),
  },
  responses: {
    200: okResponse(EditListResponseSchema),
    404: errorResponse('List not found', ListNotFound),
    400: errorResponse(
      'List title too long',
      TitleTooLong,
      'List title too long',
    ),
    403: errorResponse(
      'You do not have permission to edit this list',
      NoPermission,
    ),
    500: internalErrorResponse(
      timelineInternalErrorSchemaWithDesc,
      'Internal error',
    ),
  },
});

export const FetchListRoute = createRoute({
  method: 'get',
  tags: ['timeline'],
  path: '/v0/lists/:id',
  security: bearerAuth(),
  request: {
    params: ListIDParamsSchema,
  },
  responses: {
    200: okResponse(FetchListResponseSchema),
    404: errorResponse('List not found', ListNotFound, 'List not found'),
    500: internalErrorResponse(
      timelineInternalErrorSchemaWithDesc,
      'Internal error',
    ),
  },
});

export const DeleteListRoute = createRoute({
  method: 'delete',
  tags: ['timeline'],
  path: '/v0/lists',
  security: bearerAuth(),
  request: {
    params: ListIDParamsSchema,
  },
  responses: {
    204: noContentResponse('OK'),
    403: errorResponse(
      'You do not have permission to delete this list',
      NoPermission,
    ),
    404: errorResponse('List not found', ListNotFound, 'List not found'),
    500: internalErrorResponse(
      timelineInternalErrorSchemaWithDesc,
      'Internal error',
    ),
  },
});

export const GetListMemberRoute = createRoute({
  method: 'get',
  tags: ['timeline'],
  path: '/v0/lists/:id/members',
  request: {
    params: ListIDParamsSchema,
  },
  responses: {
    200: okResponse(GetListMemberResponseSchema),
    404: errorResponse('List not found', ListNotFound, 'List not found'),
    500: internalErrorResponse(
      timelineInternalErrorSchemaWithDesc,
      'Internal error',
    ),
  },
});

export const AppendListMemberRoute = createRoute({
  method: 'post',
  tags: ['timeline'],
  path: '/v0/lists/:id/members',
  security: bearerAuth(),
  request: {
    params: ListIDParamsSchema,
    body: jsonBody(ListMemberRequestSchema),
  },
  responses: {
    204: noContentResponse('OK'),
    400: {
      description: 'Too many members, or already a member',
      content: {
        'application/json': {
          schema: z.object({
            error: z.union([TooManyMembers, AlreadyMember]),
          }),
        },
      },
    },
    403: {
      description: 'You do not have permission to add member to this list',
      content: {
        'application/json': {
          schema: z.object({
            error: z.union([NoPermission, YouAreBlocked]),
          }),
        },
      },
    },
    404: {
      description: 'List not found',
      content: {
        'application/json': {
          schema: z.object({
            error: z.union([ListNotFound, AccountNotFound]),
          }),
        },
      },
    },
  },
});

export const DeleteListMemberRoute = createRoute({
  method: 'delete',
  tags: ['timeline'],
  path: '/v0/lists/:id/members',
  security: bearerAuth(),
  request: {
    params: ListIDParamsSchema,
    body: jsonBody(ListMemberRequestSchema),
  },
  responses: {
    204: noContentResponse('OK'),
    403: {
      description: 'You do not have permission to remove member to this list',
      content: {
        'application/json': {
          schema: z.object({
            error: z.union([NoPermission, YouAreBlocked]),
          }),
        },
      },
    },
    404: {
      description: 'List not found',
      content: {
        'application/json': {
          schema: z.object({
            error: z.union([ListNotFound, AccountNotFound]),
          }),
        },
      },
    },
  },
});

export const GetBookmarkTimelineRoute = createRoute({
  method: 'get',
  tags: ['timeline'],
  path: '/v0/timeline/bookmarks',
  request: {
    query: TimelineFilterQuerySchema,
  },
  responses: {
    200: okResponse(GetHomeTimelineResponseSchema),
    404: errorResponse('Nothing left', NothingLeft),
    400: errorResponse('Conflicting cursors', ConflictingCursors),
    500: internalErrorResponse(timelineInternalErrorSchema, 'Internal error'),
  },
});

export const GetConversationRoute = createRoute({
  method: 'get',
  tags: ['timeline'],
  path: '/v0/timeline/conversations',
  request: {},
  responses: {
    200: okResponse(GetConversationsResponseSchema),
    500: internalErrorResponse(timelineInternalErrorSchema, 'Internal error'),
  },
});
