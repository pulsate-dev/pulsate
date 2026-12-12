import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { generateDummyAccount, principalOf } from '../testData/testData.ts';
import { AccountAction, AccountPolicy } from './accountPolicy.ts';
import { actorContextOf } from './actorState.ts';

const owner = generateDummyAccount({ name: '@owner@example.com' });
const other = generateDummyAccount({ name: '@other@example.com' });
const admin = generateDummyAccount({
  name: '@admin@example.com',
  role: 'admin',
});
const frozen = generateDummyAccount({
  name: '@frozen@example.com',
  frozen: 'frozen',
});
const notActivated = generateDummyAccount({
  name: '@inactive@example.com',
  status: 'notActivated',
});

describe('AccountPolicy', () => {
  describe('edit', () => {
    it('allows an active account to edit itself', () => {
      const res = AccountPolicy.authorize(
        principalOf(owner),
        AccountAction.edit,
        owner.getID(),
        actorContextOf(Option.some(owner)),
      );

      expect(Result.isOk(res)).toBe(true);
    });

    it.each([
      {
        title: 'another account',
        principal: principalOf(other),
        context: actorContextOf(Option.some(other)),
      },
      {
        title: 'an admin editing another account',
        principal: principalOf(admin),
        context: actorContextOf(Option.some(admin)),
      },
      {
        title: 'an anonymous principal',
        principal: { kind: 'anonymous' } as const,
        context: actorContextOf(Option.none()),
      },
      {
        title: 'an account whose actor state is missing',
        principal: principalOf(owner),
        context: actorContextOf(Option.none()),
      },
      {
        title: 'an actor that does not match the principal',
        principal: principalOf(owner),
        context: actorContextOf(Option.some(other)),
      },
    ])('rejects $title', ({ principal, context }) => {
      const res = AccountPolicy.authorize(
        principal,
        AccountAction.edit,
        owner.getID(),
        context,
      );

      expect(Result.unwrapErr(res)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
    });

    it.each([
      { title: 'a frozen account', account: frozen },
      { title: 'an account that is not activated', account: notActivated },
    ])('rejects $title editing itself', ({ account }) => {
      const res = AccountPolicy.authorize(
        principalOf(account),
        AccountAction.edit,
        account.getID(),
        actorContextOf(Option.some(account)),
      );

      expect(Result.unwrapErr(res)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
    });
  });
});
