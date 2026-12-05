import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import { generateDummyID } from '../../internal/id/dummy.ts';
import type { Account } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { SessionAction, SessionPolicy } from './sessionPolicy.ts';

const ownerID = generateDummyID<Account>(new Date('2024-01-01T00:00:00Z'));
const otherID = generateDummyID<Account>(new Date('2024-01-02T00:00:00Z'));

describe('SessionPolicy', () => {
  it.each([SessionAction.revoke, SessionAction.revokeAll])(
    'allows the owner to run %s',
    (action) => {
      const res = SessionPolicy.authorize(
        { kind: 'account', accountId: ownerID },
        action,
        ownerID,
        {},
      );

      expect(Result.isOk(res)).toBe(true);
    },
  );

  it.each([
    ['another account', { kind: 'account', accountId: otherID } as const],
    ['an anonymous principal', { kind: 'anonymous' } as const],
  ])('rejects %s', (_, principal) => {
    const res = SessionPolicy.authorize(
      principal,
      SessionAction.revoke,
      ownerID,
      {},
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
  });
});
