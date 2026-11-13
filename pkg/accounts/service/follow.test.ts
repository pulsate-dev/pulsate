import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it, type MockedObject, vi } from 'vitest';

import type { EventPublisher } from '../../internal/event/mod.ts';
import { MockClock } from '../../internal/id/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryAccountFollowRepository } from '../adaptor/repository/dummy/follow.ts';
import {
  AccountAlreadyFollowingError,
  AccountInsufficientPermissionError,
} from '../model/errors.ts';
import { generateDummyAccount, principalOf } from '../testData/testData.ts';
import { FollowService } from './follow.ts';

const follower = generateDummyAccount({ name: '@johndoe@example.com' });
const target = generateDummyAccount({ name: '@testuser@example.com' });
const frozenFollower = generateDummyAccount({
  name: '@frozen@example.com',
  frozen: 'frozen',
});
const notActivatedFollower = generateDummyAccount({
  name: '@inactive@example.com',
  status: 'notActivated',
});
const accountRepository = new InMemoryAccountRepository([
  follower,
  target,
  frozenFollower,
  notActivatedFollower,
]);
const repository = new InMemoryAccountFollowRepository();
const mockClock = new MockClock(new Date('2023-09-10T00:00:00Z'));
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;
const service = new FollowService(
  repository,
  accountRepository,
  mockClock,
  eventPublisher,
);

describe('FollowService', () => {
  it('should follow', async () => {
    const res = await service.handle(
      principalOf(follower),
      '@testuser@example.com',
    );

    expect(Result.isErr(res)).toBe(false);
    expect(Result.unwrap(res).getFromID()).toBe(follower.getID());
    expect(Result.unwrap(res).getTargetID()).toBe(target.getID());
    expect(Result.unwrap(res).getDeletedAt()).toStrictEqual(Option.none());
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'account.follow.requested' }),
      expect.objectContaining({ eventName: 'account.follow.accepted' }),
    ]);
  });

  it('should not follow an account which is already followed', async () => {
    const followed = new FollowService(
      new InMemoryAccountFollowRepository(),
      accountRepository,
      mockClock,
      eventPublisher,
    );
    await followed.handle(principalOf(follower), '@testuser@example.com');

    const res = await followed.handle(
      principalOf(follower),
      '@testuser@example.com',
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(AccountAlreadyFollowingError);
  });

  it.each([
    {
      title: 'an anonymous principal',
      principal: { kind: 'anonymous' } as const,
    },
    { title: 'a frozen actor', principal: principalOf(frozenFollower) },
    {
      title: 'a not activated actor',
      principal: principalOf(notActivatedFollower),
    },
  ])('should not follow with $title', async ({ principal }) => {
    vi.clearAllMocks();

    const res = await service.handle(principal, '@testuser@example.com');

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
  });
});
