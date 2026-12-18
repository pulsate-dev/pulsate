import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it, type MockedObject, vi } from 'vitest';

import type { EventPublisher } from '../../internal/event/mod.ts';
import { MockClock } from '../../internal/id/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryAccountFollowRepository } from '../adaptor/repository/dummy/follow.ts';
import {
  AccountInsufficientPermissionError,
  AccountNotFollowingError,
} from '../model/errors.ts';
import {
  generateDummyAccount,
  generateDummyFollow,
  principalOf,
} from '../testData/testData.ts';
import { UnfollowService } from './unfollow.ts';

const follower = generateDummyAccount({ name: '@johndoe@example.com' });
const target = generateDummyAccount({ name: '@testuser@example.com' });
const frozenFollower = generateDummyAccount({
  name: '@frozen@example.com',
  frozen: 'frozen',
});
const accountRepository = new InMemoryAccountRepository([
  follower,
  target,
  frozenFollower,
]);
const follow = generateDummyFollow({
  fromID: follower.getID(),
  targetID: target.getID(),
  createdAt: new Date('2023-09-10T00:00:00Z'),
});
const repository = new InMemoryAccountFollowRepository([follow]);
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;
const service = new UnfollowService(
  repository,
  accountRepository,
  new MockClock(new Date('2023-09-11T00:00:00Z')),
  eventPublisher,
);

describe('UnfollowService', () => {
  it('should not unfollow with a principal that cannot act', async () => {
    const anonymous = await service.handle(
      { kind: 'anonymous' },
      '@testuser@example.com',
    );
    const frozen = await service.handle(
      principalOf(frozenFollower),
      '@testuser@example.com',
    );

    expect(Option.unwrap(anonymous)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
    expect(Option.unwrap(frozen)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
    expect(follow.getDeletedAt()).toStrictEqual(Option.none());
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
  });

  it('should unfollow', async () => {
    const res = await service.handle(
      principalOf(follower),
      '@testuser@example.com',
    );

    expect(Option.isSome(res)).toBe(false);
    expect(follow.getDeletedAt()).toStrictEqual(
      Option.some(new Date('2023-09-11T00:00:00Z')),
    );
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'account.follow.unfollowed' }),
    ]);
  });

  it('should not unfollow an account which is not followed', async () => {
    const res = await new UnfollowService(
      new InMemoryAccountFollowRepository(),
      accountRepository,
      new MockClock(new Date('2023-09-11T00:00:00Z')),
      eventPublisher,
    ).handle(principalOf(follower), '@testuser@example.com');

    expect(Option.unwrap(res)).toBeInstanceOf(AccountNotFollowingError);
  });
});
