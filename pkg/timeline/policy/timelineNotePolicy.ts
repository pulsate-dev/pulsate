import { Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { Note } from '../../notes/model/note.ts';
import { TimelineInsufficientPermissionError } from '../model/errors.ts';

export class TimelineNoteAction extends PolicyAction<'TimelineNote'> {
  static readonly read = new TimelineNoteAction('Note', 'read');

  private constructor(modelName: string, actionName: string) {
    super('TimelineNote', modelName, actionName);
  }
}

export type TimelineNoteContext = {
  /** Whether the principal has an active follow to the note author. */
  isFollowingAuthor: boolean;
};

const isAuthor = (principal: Principal<AccountID>, note: Note): boolean =>
  principal.kind === 'account' && principal.accountId === note.getAuthorID();

const canView = (
  principal: Principal<AccountID>,
  note: Note,
  context: TimelineNoteContext,
): boolean => {
  if (isAuthor(principal, note)) {
    return true;
  }
  switch (note.getVisibility()) {
    case 'PUBLIC':
      return true;
    case 'HOME':
      return true;
    case 'FOLLOWERS':
      return context.isFollowingAuthor;
    case 'DIRECT':
      return false;
  }
};

/** Decides whether a note fetched for a timeline may be shown to the principal. */
export const TimelineNotePolicy: Policy<
  Principal<AccountID>,
  TimelineNoteAction,
  Note,
  void,
  TimelineInsufficientPermissionError,
  TimelineNoteContext
> = {
  authorize: (principal, action, note, context) => {
    if (canView(principal, note, context)) {
      return Result.ok(undefined);
    }
    return Result.err(
      new TimelineInsufficientPermissionError('Note is not visible', {
        cause: { action: action.toString(), noteID: note.getID() },
      }),
    );
  },
};

/** Whether the read decision depends on the follow relationship, so callers can skip fetching it. */
export const requiresFollowRelation = (
  principal: Principal<AccountID>,
  note: Note,
): boolean =>
  principal.kind === 'account' &&
  note.getVisibility() === 'FOLLOWERS' &&
  !isAuthor(principal, note);
