import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';
import {
  dummyNormalAccount1,
  dummyNormalAccount2,
  principalOf,
} from '../../accounts/testData/testData.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { InMemoryListRepository } from '../adaptor/repository/dummy.ts';
import { ListNotFoundError } from '../model/errors.ts';
import type { List } from '../model/list.ts';
import { generateDummyList } from '../testData/testData.ts';
import { FetchListService } from './fetchList.ts';

const testList = generateDummyList({
  ownerId: dummyNormalAccount1.getID(),
  publicity: 'PRIVATE',
});
const repository = new InMemoryListRepository([testList]);
const service = new FetchListService(repository);
const owner = principalOf(dummyNormalAccount1);

describe('FetchListService', () => {
  it('get existing list', async () => {
    const res = await service.handle(owner, testList.getId());
    expect(Result.unwrap(res)).toBe(testList);
  });
  it('error when not exiting list', async () => {
    const res = await service.handle(owner, generateDummyID<List>());
    expect(Result.unwrapErr(res)).toBeInstanceOf(ListNotFoundError);
  });
  it("error when the list is another account's private list", async () => {
    const res = await service.handle(
      principalOf(dummyNormalAccount2),
      testList.getId(),
    );
    expect(Result.unwrapErr(res)).toBeInstanceOf(ListNotFoundError);
  });
});
