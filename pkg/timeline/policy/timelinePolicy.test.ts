import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';
import type { Account } from '../../accounts/model/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { TimelineInsufficientPermissionError } from '../model/errors.ts';
import { TimelineAction, TimelinePolicy } from './timelinePolicy.ts';

const ownerID = generateDummyID<Account>();
const otherID = generateDummyID<Account>();

describe.each([
  TimelineAction.readHome,
  TimelineAction.readBookmark,
  TimelineAction.readConversation,
])('TimelinePolicy %s', (action) => {
  it('allows the owner', () => {
    const res = TimelinePolicy.authorize(
      { kind: 'account', accountId: ownerID },
      action,
      ownerID,
      {},
    );

    expect(Result.isOk(res)).toBe(true);
  });

  it.each([
    ['another account', { kind: 'account', accountId: otherID } as const],
    ['an anonymous principal', { kind: 'anonymous' } as const],
  ])('rejects %s', (_, principal) => {
    const res = TimelinePolicy.authorize(principal, action, ownerID, {});

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      TimelineInsufficientPermissionError,
    );
  });
});
