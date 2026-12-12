import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { generateDummyAccount, principalOf } from '../testData/testData.ts';
import { actorContextOf } from './actorState.ts';
import { HeaderAction, HeaderPolicy } from './headerPolicy.ts';

const owner = generateDummyAccount({ name: '@owner@example.com' });
const other = generateDummyAccount({ name: '@other@example.com' });
const frozen = generateDummyAccount({
  name: '@frozen@example.com',
  frozen: 'frozen',
});
const notActivated = generateDummyAccount({
  name: '@inactive@example.com',
  status: 'notActivated',
});

const authorize = (
  principal: Parameters<typeof HeaderPolicy.authorize>[0],
  action: HeaderAction,
  target: typeof owner,
  actor: Option.Option<typeof owner>,
  mediumAuthor: Option.Option<typeof owner>,
) =>
  HeaderPolicy.authorize(principal, action, target.getID(), {
    ...actorContextOf(actor),
    mediumAuthorID: Option.map((a: typeof owner) => a.getID())(mediumAuthor),
  });

describe('HeaderPolicy', () => {
  describe('set', () => {
    it('allows the owner to use own medium', () => {
      const res = authorize(
        principalOf(owner),
        HeaderAction.set,
        owner,
        Option.some(owner),
        Option.some(owner),
      );

      expect(Result.isOk(res)).toBe(true);
    });

    it.each([
      {
        title: 'another account',
        principal: principalOf(other),
        actor: Option.some(other),
        author: Option.some(other),
      },
      {
        title: 'a medium of another account',
        principal: principalOf(owner),
        actor: Option.some(owner),
        author: Option.some(other),
      },
      {
        title: 'a missing medium author',
        principal: principalOf(owner),
        actor: Option.some(owner),
        author: Option.none(),
      },
      {
        title: 'an anonymous principal',
        principal: { kind: 'anonymous' } as const,
        actor: Option.none(),
        author: Option.some(owner),
      },
    ])('rejects $title', ({ principal, actor, author }) => {
      const res = authorize(principal, HeaderAction.set, owner, actor, author);

      expect(Result.unwrapErr(res)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
    });

    it.each([
      { title: 'a frozen account', account: frozen },
      { title: 'an account that is not activated', account: notActivated },
    ])('rejects $title', ({ account }) => {
      const res = authorize(
        principalOf(account),
        HeaderAction.set,
        account,
        Option.some(account),
        Option.some(account),
      );

      expect(Result.unwrapErr(res)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
    });
  });

  describe('unset', () => {
    it('allows the owner', () => {
      const res = authorize(
        principalOf(owner),
        HeaderAction.unset,
        owner,
        Option.some(owner),
        Option.none(),
      );

      expect(Result.isOk(res)).toBe(true);
    });

    it.each([
      {
        title: 'another account',
        principal: principalOf(other),
        actor: Option.some(other),
        target: owner,
      },
      {
        title: 'an anonymous principal',
        principal: { kind: 'anonymous' } as const,
        actor: Option.none(),
        target: owner,
      },
      {
        title: 'a frozen account',
        principal: principalOf(frozen),
        actor: Option.some(frozen),
        target: frozen,
      },
      {
        title: 'an account that is not activated',
        principal: principalOf(notActivated),
        actor: Option.some(notActivated),
        target: notActivated,
      },
    ])('rejects $title', ({ principal, actor, target }) => {
      const res = authorize(
        principal,
        HeaderAction.unset,
        target,
        actor,
        Option.none(),
      );

      expect(Result.unwrapErr(res)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
    });
  });
});
