import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it, vi } from 'vitest';
import {
  dummyAccounts,
  dummyNormalAccount1,
  dummyNormalAccount2,
  principalOf,
} from '../../accounts/testData/testData.ts';
import { dummyAccountModuleFacade } from '../../intermodule/testData/account.ts';
import { InMemoryListRepository } from '../adaptor/repository/dummy.ts';
import { ListNotFoundError } from '../model/errors.ts';
import { generateDummyList } from '../testData/testData.ts';
import { FetchListMemberService } from './fetchMember.ts';

describe('FetchListMemberService', () => {
  const dummyListData = generateDummyList({
    publicity: 'PRIVATE',
    ownerId: dummyNormalAccount1.getID(),
    memberIds: [dummyNormalAccount1.getID(), dummyNormalAccount2.getID()],
  });
  const repository = new InMemoryListRepository([dummyListData]);
  const service = new FetchListMemberService(
    repository,
    dummyAccountModuleFacade,
  );

  it('should fetch list members', async () => {
    vi.spyOn(dummyAccountModuleFacade, 'fetchAccounts').mockImplementation(
      async () => {
        return Result.ok(dummyAccounts);
      },
    );

    const res = await service.handle(
      principalOf(dummyNormalAccount1),
      dummyListData.getId(),
    );

    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res)).toStrictEqual(dummyAccounts);
  });

  it('should not fetch members of a private list of another account', async () => {
    const fetchAccounts = vi.spyOn(dummyAccountModuleFacade, 'fetchAccounts');
    fetchAccounts.mockClear();

    const res = await service.handle(
      principalOf(dummyNormalAccount2),
      dummyListData.getId(),
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(ListNotFoundError);
    expect(fetchAccounts).not.toHaveBeenCalled();
  });
});
