import { createRoute, z } from '@hono/zod-openapi';
import { FileNotFound } from '../drive/adaptor/presenter/errors.ts';
import {
  bearerAuth,
  errorResponse,
  internalErrorResponse,
  jsonBody,
  noContentResponse,
  okResponse,
} from '../internal/router/helper.ts';
import {
  AccountAlreadyVerified,
  AccountNameInUse,
  AccountNotFound,
  AlreadyFollowing,
  AlreadyFrozen,
  EMailInUse,
  ExpiredToken,
  FailedToLogin,
  InternalError,
  InvalidAccountName,
  InvalidEMailVerifyToken,
  InvalidRefreshToken,
  InvalidSequence,
  NoPermission,
  TooLongAccountName,
  Unauthorized,
  VulnerablePassphrase,
  YouAreBlocked,
  YouAreBot,
  YouAreFrozen,
  YouAreNotFollowing,
} from './adaptor/presenter/errors.ts';
import {
  AccountFollowParamsSchema,
  AccountIdentifierParamsSchema,
  AccountNameParamsSchema,
  AccountRelationshipsParamsSchema,
  CreateAccountRequestSchema,
  CreateAccountResponseSchema,
  GetAccountFollowingSchema,
  GetAccountRelationshipsResponseSchema,
  GetAccountResponseSchema,
  LoginRequestSchema,
  LoginResponseSchema,
  RefreshRequestSchema,
  RefreshResponseSchema,
  ResendVerificationEmailRequestSchema,
  SessionIDParamsSchema,
  SetAccountAvatarRequestSchema,
  SetAccountHeaderRequestSchema,
  UpdateAccountRequestSchema,
  UpdateAccountResponseSchema,
  VerifyEmailRequestSchema,
} from './adaptor/validator/schema.ts';

const accountInternalErrorSchema = z
  .object({ error: InternalError })
  .openapi('InternalErrorResponse');

export const CreateAccountRoute = createRoute({
  method: 'post',
  tags: ['accounts'],
  path: '/v0/accounts',
  request: {
    body: jsonBody(CreateAccountRequestSchema),
  },
  responses: {
    200: okResponse(CreateAccountResponseSchema),
    400: {
      description: 'Bad Request',
      content: {
        'application/json': {
          schema: z.object({
            error: z
              .union([
                InvalidAccountName,
                TooLongAccountName,
                InvalidSequence,
                VulnerablePassphrase,
                YouAreBot,
              ])
              .openapi({
                example: 'INVALID_ACCOUNT_NAME',
                description: 'Error codes',
              }),
          }),
        },
      },
    },
    409: {
      description: 'Conflict',
      content: {
        'application/json': {
          schema: z.object({
            error: z.union([EMailInUse, AccountNameInUse]).openapi({
              example: 'ACCOUNT_NAME_IN_USE',
              description: 'Error codes',
            }),
          }),
        },
      },
    },
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const UpdateAccountRoute = createRoute({
  method: 'patch',
  tags: ['accounts'],
  path: '/v0/accounts/:name',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
    body: jsonBody(UpdateAccountRequestSchema),
  },
  responses: {
    200: okResponse(UpdateAccountResponseSchema),
    202: {
      description: 'When email updated',
      content: {
        'application/json': {
          schema: UpdateAccountResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad Request',
      content: {
        'application/json': {
          schema: z.object({
            error: z
              .union([InvalidSequence, VulnerablePassphrase, FailedToLogin])
              .openapi({ description: 'error codes' }),
          }),
        },
      },
    },
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    409: errorResponse('Conflict', EMailInUse),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const FreezeAccountRoute = createRoute({
  method: 'put',
  tags: ['accounts'],
  path: '/v0/accounts/:name/freeze',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
  },
  responses: {
    204: noContentResponse('No Content'),
    400: errorResponse('Bad Request', AlreadyFrozen, 'account already frozen'),
    403: errorResponse(
      'Forbidden',
      NoPermission,
      'You can not do this action.',
    ),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const UnFreezeAccountRoute = createRoute({
  method: 'delete',
  tags: ['accounts'],
  path: '/v0/accounts/:name/freeze',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
  },
  responses: {
    204: noContentResponse('No Content'),
    403: errorResponse(
      'Forbidden',
      NoPermission,
      'You can not do this action.',
    ),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const ResendVerificationEmailRoute = createRoute({
  method: 'post',
  tags: ['accounts'],
  path: '/v0/accounts/:name/resend_verify_email',
  request: {
    params: AccountNameParamsSchema,
    body: jsonBody(ResendVerificationEmailRequestSchema),
  },
  responses: {
    204: noContentResponse('No Content'),
    400: {
      description: 'Bad Request',
      content: {
        'application/json': {
          schema: z.object({
            error: z.union([AccountAlreadyVerified, YouAreBot]).openapi({
              example: 'ACCOUNT_ALREADY_VERIFIED',
              description: 'Error codes',
            }),
          }),
        },
      },
    },
    403: errorResponse(
      'Forbidden',
      NoPermission,
      'You can not do this action.',
    ),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const VerifyEmailRoute = createRoute({
  method: 'post',
  tags: ['accounts'],
  path: '/v0/accounts/:name/verify_email',
  request: {
    params: AccountNameParamsSchema,
    body: jsonBody(VerifyEmailRequestSchema),
  },
  responses: {
    204: noContentResponse('No Content'),
    400: errorResponse(
      'Bad Request',
      InvalidEMailVerifyToken,
      'email address token is invalid',
    ),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const LoginRoute = createRoute({
  method: 'post',
  tags: ['accounts'],
  path: '/v0/login',
  request: {
    body: jsonBody(LoginRequestSchema),
  },
  responses: {
    200: okResponse(LoginResponseSchema),
    400: errorResponse('Bad Request', FailedToLogin, 'failed to login.'),
    403: errorResponse('Forbidden', YouAreFrozen, 'You can not login.'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const RefreshRoute = createRoute({
  method: 'post',
  tags: ['accounts'],
  path: '/v0/refresh',
  request: {
    // Required so that a request without a JSON body is validated too.
    body: { ...jsonBody(RefreshRequestSchema), required: true },
  },
  responses: {
    200: okResponse(RefreshResponseSchema),
    400: {
      description: 'Bad Request',
      content: {
        'application/json': {
          schema: z.object({
            error: z.union([InvalidRefreshToken, ExpiredToken]).openapi({
              description: 'error codes',
              example: 'INVALID_TOKEN',
            }),
          }),
        },
      },
    },
    403: errorResponse('Forbidden', YouAreFrozen, 'You can not refresh.'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const GetAccountRoute = createRoute({
  method: 'get',
  tags: ['accounts'],
  path: '/v0/accounts/:identifier',
  request: {
    params: AccountIdentifierParamsSchema,
  },
  responses: {
    200: okResponse(GetAccountResponseSchema),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const SilenceAccountRoute = createRoute({
  method: 'put',
  tags: ['accounts'],
  path: '/v0/accounts/:name/silence',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
    body: {
      content: {
        'application/json': {
          // empty body
          schema: {},
        },
      },
    },
  },
  responses: {
    204: noContentResponse('No Content'),
    403: errorResponse(
      'Forbidden',
      NoPermission,
      'You can not do this action.',
    ),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const UnSilenceAccountRoute = createRoute({
  method: 'delete',
  tags: ['accounts'],
  path: '/v0/accounts/:name/silence',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
    body: {
      content: {
        'application/json': {
          // empty body
          schema: {},
        },
      },
    },
  },
  responses: {
    204: noContentResponse('No Content'),
    403: errorResponse(
      'Forbidden',
      NoPermission,
      'You can not do this action.',
    ),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const FollowAccountRoute = createRoute({
  method: 'post',
  tags: ['accounts'],
  path: '/v0/accounts/:name/follow',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
    body: {
      content: {
        'application/json': {
          // empty body
          schema: {},
        },
      },
    },
  },
  responses: {
    204: noContentResponse('Accepted(No Content)'),
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: z
            .object({
              error: z.union([AlreadyFollowing, YouAreBlocked]),
            })
            .openapi({
              description: 'You can not do this action.',
            }),
        },
      },
    },
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const UnFollowAccountRoute = createRoute({
  method: 'delete',
  tags: ['accounts'],
  path: '/v0/accounts/:name/follow',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
    body: {
      content: {
        'application/json': {
          // empty body
          schema: {},
        },
      },
    },
  },
  responses: {
    204: noContentResponse('No Content'),
    400: errorResponse(
      'Bad request',
      YouAreNotFollowing,
      'You are not following specified account.',
    ),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const GetAccountFollowingRoute = createRoute({
  method: 'get',
  tags: ['accounts'],
  path: '/v0/accounts/:id/following',
  request: {
    params: AccountFollowParamsSchema,
  },
  responses: {
    200: okResponse(GetAccountFollowingSchema),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const GetAccountFollowerRoute = createRoute({
  method: 'get',
  tags: ['accounts'],
  path: '/v0/accounts/:id/follower',
  request: {
    params: AccountFollowParamsSchema,
  },
  responses: {
    200: okResponse(GetAccountFollowingSchema),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const SetAccountAvatarRoute = createRoute({
  method: 'post',
  tags: ['accounts'],
  path: '/v0/accounts/:name/avatar',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
    body: jsonBody(SetAccountAvatarRequestSchema),
  },
  responses: {
    204: noContentResponse('No Content'),
    403: errorResponse(
      'Forbidden',
      NoPermission,
      'You can not do this action.',
    ),
    404: {
      description: 'Not Found',
      content: {
        'application/json': {
          schema: z
            .object({
              error: z.union([AccountNotFound, FileNotFound]),
            })
            .openapi({
              description: 'account not found',
            }),
        },
      },
    },
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const UnsetAccountAvatarRoute = createRoute({
  method: 'delete',
  tags: ['accounts'],
  path: '/v0/accounts/:name/avatar',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
  },
  responses: {
    204: noContentResponse('No Content'),
    403: errorResponse(
      'Forbidden',
      NoPermission,
      'You can not do this action.',
    ),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const SetAccountHeaderRoute = createRoute({
  method: 'post',
  tags: ['accounts'],
  path: '/v0/accounts/:name/header',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
    body: jsonBody(SetAccountHeaderRequestSchema),
  },
  responses: {
    204: noContentResponse('No Content'),
    403: errorResponse(
      'Forbidden',
      NoPermission,
      'You can not do this action.',
    ),
    404: {
      description: 'Not Found',
      content: {
        'application/json': {
          schema: z
            .object({
              error: z.union([AccountNotFound, FileNotFound]),
            })
            .openapi({
              description: 'account not found',
            }),
        },
      },
    },
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const UnsetAccountHeaderRoute = createRoute({
  method: 'delete',
  tags: ['accounts'],
  path: '/v0/accounts/:name/header',
  security: bearerAuth(),
  request: {
    params: AccountNameParamsSchema,
  },
  responses: {
    204: noContentResponse('No Content'),
    403: errorResponse(
      'Forbidden',
      NoPermission,
      'You can not do this action.',
    ),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const GetAccountRelationshipsRoute = createRoute({
  method: 'get',
  tags: ['accounts'],
  path: '/v0/accounts/:id/relationships',
  security: bearerAuth(),
  request: {
    params: AccountRelationshipsParamsSchema,
  },
  responses: {
    200: okResponse(GetAccountRelationshipsResponseSchema),
    404: errorResponse('Not Found', AccountNotFound, 'account not found'),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const RevokeSessionRoute = createRoute({
  method: 'delete',
  tags: ['accounts'],
  path: '/v0/sessions/:sid',
  security: bearerAuth(),
  request: {
    params: SessionIDParamsSchema,
  },
  responses: {
    204: noContentResponse('No Content'),
    401: errorResponse(
      'Unauthorized',
      Unauthorized,
      'The current session is not valid.',
    ),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});

export const RevokeAllSessionsRoute = createRoute({
  method: 'delete',
  tags: ['accounts'],
  path: '/v0/sessions',
  security: bearerAuth(),
  responses: {
    204: noContentResponse('No Content'),
    401: errorResponse(
      'Unauthorized',
      Unauthorized,
      'The current session is not valid.',
    ),
    500: internalErrorResponse(accountInternalErrorSchema),
  },
});
