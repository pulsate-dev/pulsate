import { createRoute, z } from '@hono/zod-openapi';

import {
  NothingLeft,
  TimelineInternalError,
} from '../timeline/adaptor/presenter/errors.ts';
import {
  GetNotificationsQuerySchema,
  GetNotificationsResponseSchema,
  NotificationIDParamsSchema,
} from './adaptor/validator/schemas.ts';

export const GetNotificationsRoute = createRoute({
  method: 'get',
  path: '/v0/notifications',
  description: 'Get notifications',
  tags: ['notification'],
  request: {
    query: GetNotificationsQuerySchema,
  },
  responses: {
    200: {
      description: 'OK',
      content: {
        'application/json': {
          schema: GetNotificationsResponseSchema,
        },
      },
    },
    404: {
      description: 'Nothing left',
      content: {
        'application/json': {
          schema: z.object({
            error: NothingLeft,
          }),
        },
      },
    },
    500: {
      description: 'Internal error',
      content: {
        'application/json': {
          schema: z.object({
            error: TimelineInternalError,
          }),
        },
      },
    },
  },
});

export const PostMakeAsReadNotificationRoute = createRoute({
  method: 'post',
  tags: ['notification'],
  path: '/v0/notifications/:id/read',
  request: {
    params: NotificationIDParamsSchema,
  },
  responses: {
    204: {
      description: 'No content',
    },
    400: {
      description: 'Already read',
      content: {
        'application/json': {
          schema: z.object({ error: z.literal('ALREADY_READ') }),
        },
      },
    },
    404: {
      description: 'Not found',
      content: {
        'application/json': {
          schema: z.object({ error: z.literal('NOTIFICATION_NOT_FOUND') }),
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: z.object({
            error: z.literal('NO_PERMISSION'),
          }),
        },
      },
    },
    500: {
      description: 'Internal error',
      content: {
        'application/json': {
          schema: z.object({
            error: TimelineInternalError,
          }),
        },
      },
    },
  },
});
