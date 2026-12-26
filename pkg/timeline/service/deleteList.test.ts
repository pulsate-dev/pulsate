import { Result } from '@mikuroxina/mini-fn';
import {
  beforeEach,
  describe,
  expect,
  it,
  type MockedObject,
  vi,
} from 'vitest';
import {
  dummyFrozenAccount,
  dummyNormalAccount1,
  dummyNormalAccount2,
  principalOf,
} from '../../accounts/testData/testData.ts';
import { dummyAccountModuleFacade } from '../../intermodule/testData/account.ts';
import type { EventPublisher } from '../../internal/event/mod.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { InMemoryListRepository } from '../adaptor/repository/dummy.ts';
import { TimelineInsufficientPermissionError } from '../model/errors.ts';
import type { List } from '../model/list.ts';
import { generateDummyList } from '../testData/testData.ts';
import { DeleteListService } from './deleteList.ts';

const testList = generateDummyList({ ownerId: dummyNormalAccount1.getID() });
const frozenOwnerList = generateDummyList({
  ownerId: dummyFrozenAccount.getID(),
});

describe('DeleteListService', () => {
  const repository = new InMemoryListRepository();
  const eventPublisher = {
    publishMany: vi.fn(async () => Result.ok(undefined)),
  } as const satisfies MockedObject<EventPublisher>;
  const service = new DeleteListService(
    repository,
    dummyAccountModuleFacade,
    eventPublisher,
  );
  const owner = principalOf(dummyNormalAccount1);

  beforeEach(() => {
    repository.reset([testList, frozenOwnerList]);
    vi.clearAllMocks();
  });

  it('should delete a list', async () => {
    const res = await service.handle(owner, testList.getId());

    expect(Result.isOk(res)).toBe(true);
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'list.deleted' }),
    ]);
  });

  it('should be error when try delete not existing list', async () => {
    const res = await service.handle(owner, generateDummyID<List>());

    expect(Result.isErr(res)).toBe(true);
  });

  it.each([
    ['actor is not list owner', dummyNormalAccount2, testList],
    ['owner is frozen', dummyFrozenAccount, frozenOwnerList],
  ])('should not delete the list if %s', async (_, actor, list) => {
    const res = await service.handle(principalOf(actor), list.getId());

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      TimelineInsufficientPermissionError,
    );
    expect(Result.isOk(await repository.fetchList(list.getId()))).toBe(true);
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
  });
});
