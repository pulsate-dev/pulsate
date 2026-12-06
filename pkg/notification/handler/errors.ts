import {
  createErrorResponseMapper,
  type ErrorCodes,
} from '../../internal/router/errorMapping.ts';
import { notificationModuleLogger } from '../adaptor/logger.ts';
import { NotificationInsufficientPermissionError } from '../model/errors.ts';

const notificationErrorCodes: ErrorCodes = {
  403: { NO_PERMISSION: NotificationInsufficientPermissionError },
};

export const toNotificationErrorResponse = createErrorResponseMapper(
  notificationErrorCodes,
  notificationModuleLogger,
);
