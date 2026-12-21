import { MediaNotFoundError } from '../../drive/model/errors.ts';
import {
  createErrorResponseMapper,
  type ErrorCodes,
} from '../../internal/router/errorMapping.ts';
import { accountModuleLogger } from '../adaptor/logger.ts';
import {
  AccountAlreadyFollowingError,
  AccountAlreadyFrozenError,
  AccountAuthenticationFailedError,
  AccountAuthenticationTokenExpiredError,
  AccountAuthenticationTokenInvalidError,
  AccountCaptchaTokenInvalidError,
  AccountFollowingBlockedError,
  AccountInsufficientPermissionError,
  AccountLoginRejectedError,
  AccountMailAddressAlreadyInUseError,
  AccountMailAddressAlreadyVerifiedError,
  AccountMailAddressLengthError,
  AccountMailAddressVerificationTokenInvalidError,
  AccountNameAlreadyInUseError,
  AccountNameInvalidUsageError,
  AccountNameTooLongError,
  AccountNotFollowingError,
  AccountNotFoundError,
  AccountPassphraseInvalidSequenceError,
  AccountPassphraseRequirementsNotMetError,
  AccountRefreshTokenExpiredError,
  AccountRefreshTokenInvalidError,
} from '../model/errors.ts';
import { AccountSessionInvalidError } from '../model/session.errors.ts';

const accountErrorCodes: ErrorCodes = {
  400: {
    INVALID_ACCOUNT_NAME: AccountNameInvalidUsageError,
    TOO_LONG_ACCOUNT_NAME: AccountNameTooLongError,
    YOU_ARE_BOT: AccountCaptchaTokenInvalidError,
    INVALID_SEQUENCE: [
      AccountPassphraseInvalidSequenceError,
      AccountMailAddressLengthError,
    ],
    VULNERABLE_PASSPHRASE: AccountPassphraseRequirementsNotMetError,
    ACCOUNT_ALREADY_VERIFIED: AccountMailAddressAlreadyVerifiedError,
    ALREADY_FROZEN: AccountAlreadyFrozenError,
    YOU_ARE_NOT_FOLLOWING: AccountNotFollowingError,
    FAILED_TO_LOGIN: AccountAuthenticationFailedError,
    INVALID_TOKEN: [
      AccountMailAddressVerificationTokenInvalidError,
      AccountAuthenticationTokenInvalidError,
      AccountRefreshTokenInvalidError,
    ],
    EXPIRED_TOKEN: [
      AccountAuthenticationTokenExpiredError,
      AccountRefreshTokenExpiredError,
    ],
  },
  401: { UNAUTHORIZED: AccountSessionInvalidError },
  403: {
    NO_PERMISSION: AccountInsufficientPermissionError,
    YOU_ARE_FROZEN: AccountLoginRejectedError,
    YOU_ARE_BLOCKED: AccountFollowingBlockedError,
    ALREADY_FOLLOWING: AccountAlreadyFollowingError,
  },
  404: {
    ACCOUNT_NOT_FOUND: AccountNotFoundError,
    FILE_NOT_FOUND: MediaNotFoundError,
  },
  409: {
    EMAIL_IN_USE: AccountMailAddressAlreadyInUseError,
    ACCOUNT_NAME_IN_USE: AccountNameAlreadyInUseError,
  },
};

export const toAccountErrorResponse = createErrorResponseMapper(
  accountErrorCodes,
  accountModuleLogger,
);
