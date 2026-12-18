import {
  createErrorResponseMapper,
  type ErrorCodes,
} from '../../internal/router/errorMapping.ts';
import { notificationModuleLogger } from '../adaptor/logger.ts';
import {
  NotificationAlreadyReadError,
  NotificationInsufficientPermissionError,
  NotificationNotFoundError,
} from '../model/errors.ts';

const notificationErrorCodes: ErrorCodes = {
  400: { ALREADY_READ: NotificationAlreadyReadError },
  403: { NO_PERMISSION: NotificationInsufficientPermissionError },
  404: { NOTIFICATION_NOT_FOUND: NotificationNotFoundError },
};

export const toNotificationErrorResponse = createErrorResponseMapper(
  notificationErrorCodes,
  notificationModuleLogger,
);
