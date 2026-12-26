import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it, vi } from 'vitest';
import {
  dummyNormalAccount1,
  dummyNormalAccount2,
  principalOf,
} from '../../accounts/testData/testData.ts';
import { dummyAccountModuleFacade } from '../../intermodule/testData/account.ts';
import {
  InMemoryListRepository,
  InMemoryTimelineRepository,
} from '../adaptor/repository/dummy.ts';
import { InMemoryTimelineCacheRepository } from '../adaptor/repository/dummyCache.ts';
import { ListNotFoundError } from '../model/errors.ts';
import {
  dummyDirectNote,
  dummyFollowersNote,
  dummyHomeNote,
  dummyNoteAuthorID,
  dummyPublicNote,
  generateDummyList,
} from '../testData/testData.ts';
import { ListTimelineService } from './list.ts';
import { RebuildTimelineService } from './rebuild.ts';

describe('ListTimelineService', () => {
  const dummyList = generateDummyList({
    ownerId: dummyNormalAccount1.getID(),
    publicity: 'PRIVATE',
  });
  const dummyListID = dummyList.getId();
  const owner = principalOf(dummyNormalAccount1);
  const notBuiltList = generateDummyList({
    ownerId: dummyNormalAccount1.getID(),
    memberIds: [dummyNoteAuthorID],
  });
  const cache = new InMemoryTimelineCacheRepository();
  cache.replaceListTimeline(dummyListID, [dummyPublicNote, dummyHomeNote]);
  const repository = new InMemoryTimelineRepository([
    dummyPublicNote,
    dummyHomeNote,
    dummyFollowersNote,
    dummyDirectNote,
  ]);
  const listRepository = new InMemoryListRepository([dummyList, notBuiltList]);
  const service = new ListTimelineService(
    listRepository,
    cache,
    repository,
    new RebuildTimelineService(
      dummyAccountModuleFacade,
      listRepository,
      repository,
      cache,
    ),
  );

  it('should fetch list timeline notes', async () => {
    const res = await service.handle(owner, dummyListID, {
      hasAttachment: false,
      noNsfw: false,
    });
    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res)).toHaveLength(2);
    expect(Result.unwrap(res)).toStrictEqual([dummyHomeNote, dummyPublicNote]);
  });

  it('rebuilds a timeline which is not built yet', async () => {
    const res = await service.handle(owner, notBuiltList.getId(), {
      hasAttachment: false,
      noNsfw: false,
    });

    expect(Result.unwrap(res)).toStrictEqual([dummyHomeNote, dummyPublicNote]);
  });

  it('should notes sorted by ID, descending', async () => {
    const res = await service.handle(owner, dummyListID, {
      hasAttachment: false,
      noNsfw: false,
    });
    const sorted = [dummyPublicNote, dummyHomeNote].sort((a, b) =>
      Number(BigInt(b.getID()) - BigInt(a.getID())),
    );
    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res)).toStrictEqual(sorted);
  });

  it('should not fetch notes of a private list of another account', async () => {
    const getListTimeline = vi.spyOn(cache, 'getListTimeline');
    getListTimeline.mockClear();

    const res = await service.handle(
      principalOf(dummyNormalAccount2),
      dummyListID,
      { hasAttachment: false, noNsfw: false },
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(ListNotFoundError);
    expect(getListTimeline).not.toHaveBeenCalled();
  });
});
