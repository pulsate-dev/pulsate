import { AccountNotFoundError } from '../../accounts/model/errors.ts';
import {
  createErrorResponseMapper,
  type ErrorCodes,
} from '../../internal/router/errorMapping.ts';
import { noteModuleLogger } from '../adaptor/logger.ts';
import {
  NoteAccountSilencedError,
  NoteAlreadyReactedError,
  NoteAttachmentNotFoundError,
  NoteBookmarkAlreadyCreatedError,
  NoteBookmarkNotFoundError,
  NoteContentLengthError,
  NoteEmojiNotFoundError,
  NoteInsufficientPermissionError,
  NoteInvalidReactionError,
  NoteNotFoundError,
  NoteNotReactedYetError,
  NoteTooManyAttachmentsError,
  NoteVisibilityInvalidError,
} from '../model/errors.ts';

const noteErrorCodes: ErrorCodes = {
  400: {
    TOO_MANY_ATTACHMENTS: NoteTooManyAttachmentsError,
    TOO_MANY_CONTENT: NoteContentLengthError,
    INVALID_VISIBILITY: NoteVisibilityInvalidError,
    ALREADY_REACTED: NoteAlreadyReactedError,
    EMOJI_NOT_FOUND: [NoteEmojiNotFoundError, NoteInvalidReactionError],
    ALREADY_BOOKMARKED: NoteBookmarkAlreadyCreatedError,
  },
  403: {
    YOU_ARE_SILENCED: NoteAccountSilencedError,
    NO_PERMISSION: NoteInsufficientPermissionError,
  },
  404: {
    NOTE_NOT_FOUND: NoteNotFoundError,
    NOTE_BOOKMARK_NOT_FOUND: NoteBookmarkNotFoundError,
    ATTACHMENT_NOT_FOUND: NoteAttachmentNotFoundError,
    NOT_REACTED: NoteNotReactedYetError,
    ACCOUNT_NOT_FOUND: AccountNotFoundError,
  },
};

export const toNoteErrorResponse = createErrorResponseMapper(
  noteErrorCodes,
  noteModuleLogger,
);
