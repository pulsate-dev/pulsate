import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import type { Account } from '../../accounts/model/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { DriveInsufficientPermissionError } from '../model/errors.ts';
import { MediumAction, MediumPolicy } from './mediumPolicy.ts';

const ownerID = generateDummyID<Account>(new Date('2024-01-01T00:00:00Z'));
const otherID = generateDummyID<Account>(new Date('2024-01-02T00:00:00Z'));

describe.each([MediumAction.read, MediumAction.upload])(
  'MediumPolicy %s',
  (action) => {
    it('allows the owner', () => {
      const res = MediumPolicy.authorize(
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
      const res = MediumPolicy.authorize(principal, action, ownerID, {});

      expect(Result.unwrapErr(res)).toBeInstanceOf(
        DriveInsufficientPermissionError,
      );
    });
  },
);
