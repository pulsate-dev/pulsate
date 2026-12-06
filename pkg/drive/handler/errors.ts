import {
  createErrorResponseMapper,
  type ErrorCodes,
} from '../../internal/router/errorMapping.ts';
import { driveModuleLogger } from '../adaptor/logger.ts';
import { MediaNotFoundError } from '../model/errors.ts';

const driveErrorCodes: ErrorCodes = {
  404: { FILE_NOT_FOUND: MediaNotFoundError },
};

export const toDriveErrorResponse = createErrorResponseMapper(
  driveErrorCodes,
  driveModuleLogger,
);
