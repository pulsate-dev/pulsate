import { AccountNotFoundError } from '../../accounts/model/errors.ts';
import {
  createErrorResponseMapper,
  type ErrorCodes,
} from '../../internal/router/errorMapping.ts';
import { timelineModuleLogger } from '../adaptor/logger.ts';
import {
  ListMemberAlreadyExistsError,
  ListNotFoundError,
  ListTitleLengthInvalidError,
  ListTooManyMembersError,
  TimelineBlockedByAccountError,
  TimelineConflictingCursorsError,
  TimelineInsufficientPermissionError,
  TimelineNoMoreNotesError,
} from '../model/errors.ts';

const timelineErrorCodes: ErrorCodes = {
  400: {
    TITLE_TOO_LONG: ListTitleLengthInvalidError,
    TOO_MANY_MEMBERS: ListTooManyMembersError,
    ALREADY_MEMBER: ListMemberAlreadyExistsError,
    CONFLICTING_CURSORS: TimelineConflictingCursorsError,
  },
  403: {
    YOU_ARE_BLOCKED: TimelineBlockedByAccountError,
    NO_PERMISSION: TimelineInsufficientPermissionError,
  },
  404: {
    LIST_NOT_FOUND: ListNotFoundError,
    NOTHING_LEFT: TimelineNoMoreNotesError,
    ACCOUNT_NOT_FOUND: AccountNotFoundError,
  },
};

export const toTimelineErrorResponse = createErrorResponseMapper(
  timelineErrorCodes,
  timelineModuleLogger,
);
