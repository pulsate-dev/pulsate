import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';
import type { Account } from '../../../accounts/model/account.ts';
import { AccountNotFoundError } from '../../../accounts/model/errors.ts';
import { generateDummyAccount } from '../../../accounts/testData/testData.ts';
import type { AccountModuleFacade } from '../../../intermodule/account.ts';
import type { EventID } from '../../../internal/event/type.ts';
import { generateDummyID } from '../../../internal/id/dummy.ts';
import type { Note } from '../../../notes/model/note.ts';
import { InMemoryTimelineCacheRepository } from '../repository/dummyCache.ts';
import { AccountEventHandler } from './accountEvent.ts';

const target = generateDummyAccount();
const other = generateDummyID<Account>();
const noteID = generateDummyID<Note>();

const setUp = (targetExists: boolean) => {
  const cache = new InMemoryTimelineCacheRepository([
    [target.getID(), [noteID]],
    [other, [noteID]],
  ]);
  const accountModule = {
    fetchAccount: async () =>
      targetExists
        ? Result.ok(target)
        : Result.err(new AccountNotFoundError('not found', { cause: null })),
  } as unknown as AccountModuleFacade;
  const handler = new AccountEventHandler({
    accountModule,
    timelineCacheRepository: cache,
  });
  const handle = (eventName: string) =>
    handler.handle({
      id: 'event-1' as EventID,
      eventName,
      target: target.getID(),
      actor: other,
      payload: {},
      occurredAt: new Date('2026-01-01T00:00:00.000Z'),
    });
  return { cache, handle };
};

describe('AccountEventHandler', () => {
  it('deletes the home timeline of only the frozen account', async () => {
    const { cache, handle } = setUp(false);

    const res = await handle('account.admin.frozen');

    expect(Result.isOk(res)).toBe(true);
    expect(Result.isErr(await cache.getHomeTimeline(target.getID()))).toBe(
      true,
    );
    expect(Result.unwrap(await cache.getHomeTimeline(other))).toStrictEqual([
      noteID,
    ]);
  });

  it.each([
    ['an account that was unfrozen later', true, 'account.admin.frozen'],
    ['other events', false, 'account.admin.silenced'],
  ])('keeps the home timeline for %s', async (_, exists, eventName) => {
    const { cache, handle } = setUp(exists);

    const res = await handle(eventName);

    expect(Result.isOk(res)).toBe(true);
    expect(
      Result.unwrap(await cache.getHomeTimeline(target.getID())),
    ).toStrictEqual([noteID]);
  });
});
