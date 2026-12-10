import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { generateDummyAccount, principalOf } from '../testData/testData.ts';
import { actorContextOf } from './actorState.ts';
import { FollowAction, FollowPolicy } from './followPolicy.ts';

const follower = generateDummyAccount({ name: '@follower@example.com' });
const target = generateDummyAccount({ name: '@target@example.com' });
const frozen = generateDummyAccount({
  name: '@frozen@example.com',
  frozen: 'frozen',
});
const notActivated = generateDummyAccount({
  name: '@inactive@example.com',
  status: 'notActivated',
});

describe('FollowPolicy', () => {
  describe.each([FollowAction.follow, FollowAction.unfollow])(
    '%s',
    (action) => {
      it('allows an active account', () => {
        const res = FollowPolicy.authorize(
          principalOf(follower),
          action,
          target.getID(),
          actorContextOf(Option.some(follower)),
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
          title: 'a frozen account',
          principal: principalOf(frozen),
          actor: Option.some(frozen),
        },
        {
          title: 'an account that is not activated',
          principal: principalOf(notActivated),
          actor: Option.some(notActivated),
        },
        {
          title: 'an actor that does not match the principal',
          principal: principalOf(follower),
          actor: Option.some(target),
        },
      ])('rejects $title', ({ principal, actor }) => {
        const res = FollowPolicy.authorize(
          principal,
          action,
          target.getID(),
          actorContextOf(actor),
        );

        expect(Result.unwrapErr(res)).toBeInstanceOf(
          AccountInsufficientPermissionError,
        );
      });
    },
  );
});
