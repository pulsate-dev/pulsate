import { Result } from '@mikuroxina/mini-fn';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  dummyNormalAccount1,
  dummyNormalAccount2,
  principalOf,
} from '../../accounts/testData/testData.ts';
import { dummyAccountModuleFacade } from '../../intermodule/testData/account.ts';
import { InMemoryListRepository } from '../adaptor/repository/dummy.ts';
import {
  ListTitleLengthInvalidError,
  TimelineInsufficientPermissionError,
} from '../model/errors.ts';
import type { List } from '../model/list.ts';
import { generateDummyList } from '../testData/testData.ts';
import { EditListService } from './editList.ts';

const repository = new InMemoryListRepository();
const service = new EditListService(repository, dummyAccountModuleFacade);
const owner = principalOf(dummyNormalAccount1);

describe('EditListService', () => {
  let testList: List;
  beforeEach(async () => {
    repository.reset();
    testList = generateDummyList({
      title: 'Test List',
      ownerId: dummyNormalAccount1.getID(),
    });
    await repository.create(testList);
  });

  it('should edit publicity', async () => {
    const res = await service.editPublicity(owner, testList.getId(), 'PRIVATE');

    expect(Result.isOk(res)).toBe(true);
    expect(testList.isPublic()).toBe(false);
    expect((await repository.fetchList(testList.getId()))[1]).toBe(testList);
  });

  it('should edit title', async () => {
    const res = await service.editTitle(owner, testList.getId(), 'Edited');

    expect(Result.isOk(res)).toBe(true);
    expect(testList.getTitle()).toBe('Edited');
    expect((await repository.fetchList(testList.getId()))[1]).toBe(testList);
  });

  it('should return ListTitleLengthInvalidError when title is empty', async () => {
    const res = await service.editTitle(owner, testList.getId(), '');

    expect(Result.isErr(res)).toBe(true);
    expect(Result.unwrapErr(res)).toBeInstanceOf(ListTitleLengthInvalidError);
    expect(testList.getTitle()).toBe('Test List');
  });

  it('should return ListTitleLengthInvalidError when title exceeds 100 chars', async () => {
    const tooLong = 'a'.repeat(101);
    const res = await service.editTitle(owner, testList.getId(), tooLong);

    expect(Result.isErr(res)).toBe(true);
    expect(Result.unwrapErr(res)).toBeInstanceOf(ListTitleLengthInvalidError);
    expect(testList.getTitle()).toBe('Test List');
  });

  it('should not edit the list if actor is not list owner', async () => {
    const other = principalOf(dummyNormalAccount2);
    const titleRes = await service.editTitle(other, testList.getId(), 'Edited');
    const publicityRes = await service.editPublicity(
      other,
      testList.getId(),
      'PRIVATE',
    );

    expect(Result.unwrapErr(titleRes)).toBeInstanceOf(
      TimelineInsufficientPermissionError,
    );
    expect(Result.unwrapErr(publicityRes)).toBeInstanceOf(
      TimelineInsufficientPermissionError,
    );
    expect(testList.getTitle()).toBe('Test List');
    expect(testList.isPublic()).toBe(true);
  });
});
