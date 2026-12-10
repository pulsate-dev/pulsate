import {
  createErrorResponseMapper,
  type ErrorCodes,
} from '../../internal/router/errorMapping.ts';
import { driveModuleLogger } from '../adaptor/logger.ts';
import {
  DriveInsufficientPermissionError,
  MediaNotFoundError,
} from '../model/errors.ts';

const driveErrorCodes: ErrorCodes = {
  403: { NO_PERMISSION: DriveInsufficientPermissionError },
  404: { FILE_NOT_FOUND: MediaNotFoundError },
};

export const toDriveErrorResponse = createErrorResponseMapper(
  driveErrorCodes,
  driveModuleLogger,
);
