import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import { generateDummyID } from '../../internal/id/dummy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { Account, AccountID } from '../model/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import {
  AccountAction,
  type AccountEditContext,
  AccountPolicy,
} from './accountPolicy.ts';

const ownerID = generateDummyID<Account>(new Date('2024-01-01T00:00:00Z'));
const otherID = generateDummyID<Account>(new Date('2024-01-02T00:00:00Z'));

const principalOf = (accountId: AccountID): Principal<AccountID> => ({
  kind: 'account',
  accountId,
});

const contextOf = (
  overrides: Partial<{
    id: AccountID;
    isFrozen: boolean;
    isActivated: boolean;
  }> = {},
): AccountEditContext => ({
  actor: Option.some({
    id: ownerID,
    isFrozen: false,
    isActivated: true,
    ...overrides,
  }),
});

describe('AccountPolicy', () => {
  describe('edit', () => {
    it('allows an active account to edit itself', () => {
      const res = AccountPolicy.authorize(
        principalOf(ownerID),
        AccountAction.edit,
        ownerID,
        contextOf(),
      );

      expect(Result.isOk(res)).toBe(true);
    });

    it.each([
      {
        title: 'another account',
        principal: principalOf(otherID),
        context: contextOf({ id: otherID }),
      },
      {
        title: 'an anonymous principal',
        principal: { kind: 'anonymous' } as const,
        context: contextOf(),
      },
      {
        title: 'an anonymous principal without actor state',
        principal: { kind: 'anonymous' } as const,
        context: { actor: Option.none() },
      },
      {
        title: 'an account whose actor state is missing',
        principal: principalOf(ownerID),
        context: { actor: Option.none() },
      },
      {
        title: 'a frozen account',
        principal: principalOf(ownerID),
        context: contextOf({ isFrozen: true }),
      },
      {
        title: 'an account that is not activated',
        principal: principalOf(ownerID),
        context: contextOf({ isActivated: false }),
      },
      {
        title: 'an actor that does not match the principal',
        principal: principalOf(ownerID),
        context: contextOf({ id: otherID }),
      },
    ])('rejects $title', ({ principal, context }) => {
      const res = AccountPolicy.authorize(
        principal,
        AccountAction.edit,
        ownerID,
        context,
      );

      expect(Result.unwrapErr(res)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
    });
  });
});
