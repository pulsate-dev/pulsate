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
import { TimelineInsufficientPermissionError } from '../model/errors.ts';
import {
  dummyDirectNote,
  dummyFollowersNote,
  dummyHomeNote,
  dummyNoteAuthorID,
  dummyPublicNote,
} from '../testData/testData.ts';
import { HomeTimelineService } from './home.ts';
import { RebuildTimelineService } from './rebuild.ts';

describe('HomeTimelineService', () => {
  const timelineCacheRepository = new InMemoryTimelineCacheRepository();
  timelineCacheRepository.replaceHomeTimeline(dummyNormalAccount1.getID(), [
    dummyPublicNote,
    dummyHomeNote,
    dummyFollowersNote,
  ]);
  const timelineRepository = new InMemoryTimelineRepository([
    dummyPublicNote,
    dummyHomeNote,
    dummyFollowersNote,
    dummyDirectNote,
  ]);
  const homeTimelineService = new HomeTimelineService(
    timelineCacheRepository,
    timelineRepository,
    new RebuildTimelineService(
      dummyAccountModuleFacade,
      new InMemoryListRepository(),
      timelineRepository,
      timelineCacheRepository,
    ),
  );

  it('rebuilds a timeline which has only pushed notes', async () => {
    const accountID = dummyNoteAuthorID;
    await timelineCacheRepository.addNotesToHomeTimeline(accountID, [
      dummyFollowersNote,
    ]);
    vi.spyOn(dummyAccountModuleFacade, 'fetchFollowings').mockResolvedValueOnce(
      Result.ok([]),
    );

    const res = await homeTimelineService.fetchHomeTimeline(
      { kind: 'account', accountId: accountID },
      accountID,
      {
        hasAttachment: false,
        noNsfw: false,
      },
    );

    expect(Result.unwrap(res).map((v) => v.getID())).toStrictEqual([
      dummyFollowersNote.getID(),
      dummyHomeNote.getID(),
      dummyPublicNote.getID(),
    ]);
  });

  it('Successfully get home timeline', async () => {
    const res = await homeTimelineService.fetchHomeTimeline(
      principalOf(dummyNormalAccount1),
      dummyNormalAccount1.getID(),
      {
        hasAttachment: false,
        noNsfw: false,
      },
    );

    expect(Result.unwrap(res).map((v) => v.getID())).toStrictEqual([
      dummyFollowersNote.getID(),
      dummyHomeNote.getID(),
      dummyPublicNote.getID(),
    ]);
  });

  it('with beforeId cursor', async () => {
    const res = await homeTimelineService.fetchHomeTimeline(
      principalOf(dummyNormalAccount1),
      dummyNormalAccount1.getID(),
      {
        hasAttachment: false,
        noNsfw: false,
        beforeId: dummyHomeNote.getID(),
      },
    );

    expect(Result.unwrap(res).map((v) => v.getID())).toStrictEqual([
      dummyPublicNote.getID(),
    ]);
  });

  it('with afterID cursor', async () => {
    const res = await homeTimelineService.fetchHomeTimeline(
      principalOf(dummyNormalAccount1),
      dummyNormalAccount1.getID(),
      {
        hasAttachment: false,
        noNsfw: false,
        afterId: dummyHomeNote.getID(),
      },
    );

    expect(Result.unwrap(res).map((v) => v.getID())).toStrictEqual([
      dummyFollowersNote.getID(),
    ]);
  });

  it('with both beforeId and afterID cursor', async () => {
    const res = await homeTimelineService.fetchHomeTimeline(
      principalOf(dummyNormalAccount1),
      dummyNormalAccount1.getID(),
      {
        hasAttachment: false,
        noNsfw: false,
        beforeId: dummyPublicNote.getID(),
        afterId: dummyFollowersNote.getID(),
      },
    );

    expect(Result.isErr(res)).toBe(true);
  });

  it('should reject reading the home timeline of another account', async () => {
    const res = await homeTimelineService.fetchHomeTimeline(
      principalOf(dummyNormalAccount2),
      dummyNormalAccount1.getID(),
      { hasAttachment: false, noNsfw: false },
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      TimelineInsufficientPermissionError,
    );
  });
});
