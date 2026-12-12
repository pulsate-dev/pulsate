import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { generateDummyAccount, principalOf } from '../testData/testData.ts';
import {
  AccountModerationAction,
  AccountModerationPolicy,
} from './accountModerationPolicy.ts';
import { actorContextOf } from './actorState.ts';

const admin = generateDummyAccount({
  name: '@admin@example.com',
  role: 'admin',
});
const moderator = generateDummyAccount({
  name: '@moderator@example.com',
  role: 'moderator',
});
const normal = generateDummyAccount({ name: '@normal@example.com' });
const otherNormal = generateDummyAccount({ name: '@other@example.com' });
const frozenAdmin = generateDummyAccount({
  name: '@frozen@example.com',
  role: 'admin',
  frozen: 'frozen',
});
const notActivatedAdmin = generateDummyAccount({
  name: '@inactive@example.com',
  role: 'admin',
  status: 'notActivated',
});

const actions = [
  AccountModerationAction.freeze,
  AccountModerationAction.unfreeze,
  AccountModerationAction.silence,
  AccountModerationAction.unsilence,
];

describe('AccountModerationPolicy', () => {
  const authorize = (
    actor: typeof admin,
    action: AccountModerationAction,
    target: typeof admin,
  ) =>
    AccountModerationPolicy.authorize(
      principalOf(actor),
      action,
      target.getID(),
      {
        ...actorContextOf(Option.some(actor)),
        target: { role: target.getRole() },
      },
    );

  describe.each(actions.map((action) => [action.toString(), action] as const))(
    '%s',
    (_, action) => {
      it.each([
        { title: 'admin to normal', actor: admin, target: normal },
        { title: 'admin to moderator', actor: admin, target: moderator },
        { title: 'admin to admin', actor: admin, target: frozenAdmin },
        { title: 'moderator to normal', actor: moderator, target: normal },
      ])('allows $title', ({ actor, target }) => {
        expect(Result.isOk(authorize(actor, action, target))).toBe(true);
      });

      it.each([
        { title: 'self', actor: admin, target: admin },
        { title: 'normal to normal', actor: normal, target: otherNormal },
        { title: 'moderator to admin', actor: moderator, target: admin },
        {
          title: 'moderator to moderator',
          actor: moderator,
          target: generateDummyAccount({
            name: '@moderator2@example.com',
            role: 'moderator',
          }),
        },
        { title: 'frozen admin to normal', actor: frozenAdmin, target: normal },
        {
          title: 'not activated admin to normal',
          actor: notActivatedAdmin,
          target: normal,
        },
      ])('rejects $title', ({ actor, target }) => {
        expect(
          Result.unwrapErr(authorize(actor, action, target)),
        ).toBeInstanceOf(AccountInsufficientPermissionError);
      });

      it('rejects an anonymous principal', () => {
        const res = AccountModerationPolicy.authorize(
          { kind: 'anonymous' },
          action,
          normal.getID(),
          { ...actorContextOf(Option.none()), target: { role: 'normal' } },
        );

        expect(Result.unwrapErr(res)).toBeInstanceOf(
          AccountInsufficientPermissionError,
        );
      });
    },
  );
});
