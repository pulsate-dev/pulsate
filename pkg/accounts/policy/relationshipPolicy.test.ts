import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { generateDummyAccount, principalOf } from '../testData/testData.ts';
import { actorContextOf } from './actorState.ts';
import {
  RelationshipAction,
  RelationshipPolicy,
} from './relationshipPolicy.ts';

const viewer = generateDummyAccount({ name: '@viewer@example.com' });
const target = generateDummyAccount({ name: '@target@example.com' });
const frozen = generateDummyAccount({
  name: '@frozen@example.com',
  frozen: 'frozen',
});

describe('RelationshipPolicy', () => {
  describe('read', () => {
    it.each([
      { title: 'an active account', account: viewer },
      { title: 'a frozen account', account: frozen },
    ])('allows $title', ({ account }) => {
      const res = RelationshipPolicy.authorize(
        principalOf(account),
        RelationshipAction.read,
        target.getID(),
        actorContextOf(Option.some(account)),
      );

      expect(Result.isOk(res)).toBe(true);
    });

    it.each([
      {
        title: 'an anonymous principal',
        principal: { kind: 'anonymous' } as const,
        actor: Option.none(),
      },
      {
        title: 'an actor that does not match the principal',
        principal: principalOf(viewer),
        actor: Option.some(target),
      },
    ])('rejects $title', ({ principal, actor }) => {
      const res = RelationshipPolicy.authorize(
        principal,
        RelationshipAction.read,
        target.getID(),
        actorContextOf(actor),
      );

      expect(Result.unwrapErr(res)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
    });
  });
});
