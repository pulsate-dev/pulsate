import { Result } from '@mikuroxina/mini-fn';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '../../accounts/model/account.ts';
import {
  dummyNormalAccount1,
  partialAccount1,
} from '../../accounts/testData/testData.ts';
import { dummyAccountModuleFacade } from '../../intermodule/testData/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { generateDummyNote } from '../../notes/testData/testData.ts';
import {
  InMemoryListRepository,
  InMemoryTimelineRepository,
} from '../adaptor/repository/dummy.ts';
import { InMemoryTimelineCacheRepository } from '../adaptor/repository/dummyCache.ts';
import { ListNotFoundError } from '../model/errors.ts';
import type { List } from '../model/list.ts';
import {
  dummyDirectNote,
  dummyFollowersNote,
  dummyHomeNote,
  dummyNoteAuthorID,
  dummyPublicNote,
  generateDummyList,
} from '../testData/testData.ts';
import { RebuildTimelineService } from './rebuild.ts';

describe('RebuildTimelineService', () => {
  const accountID = dummyNormalAccount1.getID();
  const ownNote = generateDummyNote({
    authorID: accountID,
    createdAt: new Date('2023/09/05 00:00:00'),
  });
  const unrelatedNote = generateDummyNote({
    authorID: generateDummyID<Account>(new Date('2023/01/01')),
    createdAt: new Date('2023/09/25 00:00:00'),
  });
  const list = generateDummyList({
    memberIds: [dummyNoteAuthorID],
    ownerId: accountID,
  });
  const cacheRepository = new InMemoryTimelineCacheRepository();
  const timelineRepository = new InMemoryTimelineRepository([
    ownNote,
    unrelatedNote,
    dummyPublicNote,
    dummyHomeNote,
    dummyFollowersNote,
    dummyDirectNote,
  ]);
  const service = new RebuildTimelineService(
    dummyAccountModuleFacade,
    new InMemoryListRepository([list]),
    timelineRepository,
    cacheRepository,
  );

  beforeEach(() => {
    cacheRepository.reset();
    vi.spyOn(dummyAccountModuleFacade, 'fetchFollowings').mockResolvedValue(
      Result.ok([{ ...partialAccount1, id: dummyNoteAuthorID }]),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rebuilds home timeline from own and following notes without direct notes', async () => {
    const res = await service.rebuildHome(accountID);

    expect(Result.isOk(res)).toBe(true);
    const timeline = await cacheRepository.getHomeTimeline(accountID);
    expect(Result.unwrap(timeline)).toEqual([
      dummyFollowersNote.getID(),
      dummyHomeNote.getID(),
      dummyPublicNote.getID(),
      ownNote.getID(),
    ]);
  });

  it('removes cached notes which do not belong to the home timeline', async () => {
    await cacheRepository.addNotesToHomeTimeline(accountID, [unrelatedNote]);

    await service.rebuildHome(accountID);

    const timeline = await cacheRepository.getHomeTimeline(accountID);
    expect(Result.unwrap(timeline)).not.toContain(unrelatedNote.getID());
  });

  it('removes cached notes which do not belong to the list timeline', async () => {
    await cacheRepository.addNotesToList(list.getId(), [unrelatedNote]);

    await service.rebuildList(list.getId());

    const timeline = await cacheRepository.getListTimeline(list.getId());
    expect(Result.unwrap(timeline)).not.toContain(unrelatedNote.getID());
  });

  it('rebuilds list timeline from member notes without followers or direct notes', async () => {
    const res = await service.rebuildList(list.getId());

    expect(Result.isOk(res)).toBe(true);
    const timeline = await cacheRepository.getListTimeline(list.getId());
    expect(Result.unwrap(timeline)).toEqual([
      dummyHomeNote.getID(),
      dummyPublicNote.getID(),
    ]);
  });

  it('fails to rebuild a list which does not exist', async () => {
    const res = await service.rebuildList(
      generateDummyID<List>(new Date('2023/01/01')),
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(ListNotFoundError);
  });
});
