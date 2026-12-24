import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';
import { dummyAccountModuleFacade } from '../../intermodule/testData/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import {
  InMemoryListRepository,
  InMemoryTimelineRepository,
} from '../adaptor/repository/dummy.ts';
import { InMemoryTimelineCacheRepository } from '../adaptor/repository/dummyCache.ts';
import type { List } from '../model/list.ts';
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
  const dummyListID = generateDummyID<List>();
  const list = generateDummyList({
    id: generateDummyID<List>(new Date('2023/01/01')),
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
  const rebuildService = new RebuildTimelineService(
    dummyAccountModuleFacade,
    new InMemoryListRepository([list]),
    repository,
    cache,
  );
  const service = new ListTimelineService(cache, repository, rebuildService);

  it('should fetch list timeline notes', async () => {
    const res = await service.handle(dummyListID, {
      hasAttachment: false,
      noNsfw: false,
    });
    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res)).toHaveLength(2);
    expect(Result.unwrap(res)).toStrictEqual([dummyHomeNote, dummyPublicNote]);
  });

  it('rebuilds a timeline which is not built yet', async () => {
    const res = await service.handle(list.getId(), {
      hasAttachment: false,
      noNsfw: false,
    });

    expect(Result.unwrap(res)).toStrictEqual([dummyHomeNote, dummyPublicNote]);
  });

  it('should notes sorted by ID, descending', async () => {
    const res = await service.handle(dummyListID, {
      hasAttachment: false,
      noNsfw: false,
    });
    const sorted = [dummyPublicNote, dummyHomeNote].sort((a, b) =>
      Number(BigInt(b.getID()) - BigInt(a.getID())),
    );
    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res)).toStrictEqual(sorted);
  });
});
