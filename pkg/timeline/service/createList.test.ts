import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it, type MockedObject, vi } from 'vitest';
import {
  dummyFrozenAccount,
  dummyNormalAccount1,
  principalOf,
} from '../../accounts/testData/testData.ts';
import { dummyAccountModuleFacade } from '../../intermodule/testData/account.ts';
import type { EventPublisher } from '../../internal/event/mod.ts';
import { MockClock, SnowflakeIDGenerator } from '../../internal/id/mod.ts';
import { InMemoryListRepository } from '../adaptor/repository/dummy.ts';
import { TimelineInsufficientPermissionError } from '../model/errors.ts';
import { CreateListService } from './createList.ts';

describe('CreateListService', () => {
  const owner = dummyNormalAccount1;
  const repository = new InMemoryListRepository();
  const eventPublisher = {
    publishMany: vi.fn(async () => Result.ok(undefined)),
  } as const satisfies MockedObject<EventPublisher>;
  const service = new CreateListService(
    new SnowflakeIDGenerator(0, {
      now: () => BigInt(new Date('2023-10-10T00:00:00Z').getTime()),
    }),
    repository,
    dummyAccountModuleFacade,
    new MockClock(new Date('2023-09-10T00:00:00Z')),
    eventPublisher,
  );

  it('should create a list', async () => {
    const res = await service.handle(
      principalOf(owner),
      'Hello world',
      true,
      owner.getID(),
    );

    expect(Result.isOk(res)).toBe(true);
    const unwrapped = Result.unwrap(res);
    expect(unwrapped.getTitle()).toBe('Hello world');
    expect(unwrapped.isPublic()).toBe(true);
    expect(unwrapped.getOwnerId()).toBe(owner.getID());
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'list.created' }),
    ]);
  });

  it('should not create a list if the actor is frozen', async () => {
    eventPublisher.publishMany.mockClear();
    const frozen = dummyFrozenAccount;

    const res = await service.handle(
      principalOf(frozen),
      'Hello world',
      true,
      frozen.getID(),
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      TimelineInsufficientPermissionError,
    );
    expect(
      Result.unwrap(await repository.fetchListsByOwnerId(frozen.getID())),
    ).toHaveLength(0);
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
  });
});
