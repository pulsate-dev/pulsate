import { Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import { TimelineInsufficientPermissionError } from '../model/errors.ts';

export class TimelineAction extends PolicyAction<'Timeline'> {
  static readonly readHome = new TimelineAction('Home', 'read');
  static readonly readBookmark = new TimelineAction('Bookmark', 'read');
  static readonly readConversation = new TimelineAction('Conversation', 'read');

  private constructor(modelName: string, actionName: string) {
    super('Timeline', modelName, actionName);
  }
}

/**
 * For timelines that only their owner can read.
 * The resource is the ID of the account that owns the timeline.
 */
export const TimelinePolicy: Policy<
  Principal<AccountID>,
  TimelineAction,
  AccountID,
  void,
  TimelineInsufficientPermissionError
> = {
  authorize: (principal, action, resource) => {
    if (principal.kind === 'account' && principal.accountId === resource) {
      return Result.ok(undefined);
    }
    return Result.err(
      new TimelineInsufficientPermissionError(
        'Only the owner can read the timeline',
        { cause: { action: action.toString(), resource } },
      ),
    );
  },
};
