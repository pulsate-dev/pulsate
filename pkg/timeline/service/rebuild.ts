import { Cat, Ether, Promise, type Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import {
  type AccountModuleFacade,
  accountModuleFacadeSymbol,
} from '../../intermodule/account.ts';
import { timelineModuleLogger } from '../adaptor/logger.ts';
import type { ListID } from '../model/list.ts';
import {
  type ListRepository,
  listRepoSymbol,
  TIMELINE_CACHE_LIMIT,
  type TimelineNotesCacheRepository,
  type TimelineRepository,
  timelineNotesCacheRepoSymbol,
  timelineRepoSymbol,
} from '../model/repository.ts';

/**
 * Restores timeline caches which were lost or never created.
 * NOTE: The existing cache is discarded, so that notes which no longer belong to
 * the timeline do not remain. Notes pushed while rebuilding may be lost.
 */
export class RebuildTimelineService {
  readonly #accountModule: AccountModuleFacade;
  readonly #listRepository: ListRepository;
  readonly #timelineRepository: TimelineRepository;
  readonly #timelineNotesCacheRepository: TimelineNotesCacheRepository;
  constructor(
    accountModule: AccountModuleFacade,
    listRepository: ListRepository,
    timelineRepository: TimelineRepository,
    timelineNotesCacheRepository: TimelineNotesCacheRepository,
  ) {
    this.#accountModule = accountModule;
    this.#listRepository = listRepository;
    this.#timelineRepository = timelineRepository;
    this.#timelineNotesCacheRepository = timelineNotesCacheRepository;
  }

  async rebuildHome(accountID: AccountID): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('followings', this.#accountModule.fetchFollowings(accountID))
      .addMWith('notes', ({ followings }) =>
        this.#timelineRepository.fetchLatestNotes({
          authorIDs: [accountID, ...followings.map((v) => v.id)],
          includeFollowersNotes: true,
          limit: TIMELINE_CACHE_LIMIT,
        }),
      )
      .runWith(({ notes }) =>
        monad.map(() => [])(
          this.#timelineNotesCacheRepository.replaceHomeTimeline(
            accountID,
            notes,
          ),
        ),
      )
      .finish(({ notes }) => {
        timelineModuleLogger.info('Rebuilt home timeline cache', {
          accountID,
          noteCount: notes.length,
        });
        return undefined;
      });
  }

  async rebuildList(listID: ListID): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('list', this.#listRepository.fetchList(listID))
      .addMWith('notes', ({ list }) =>
        this.#timelineRepository.fetchLatestNotes({
          authorIDs: list.getMemberIds(),
          includeFollowersNotes: false,
          limit: TIMELINE_CACHE_LIMIT,
        }),
      )
      .runWith(({ notes }) =>
        monad.map(() => [])(
          this.#timelineNotesCacheRepository.replaceListTimeline(listID, notes),
        ),
      )
      .finish(({ notes }) => {
        timelineModuleLogger.info('Rebuilt list timeline cache', {
          listID,
          noteCount: notes.length,
        });
        return undefined;
      });
  }
}
export const rebuildTimelineSymbol =
  Ether.newEtherSymbol<RebuildTimelineService>();
export const rebuildTimeline = Ether.newEther(
  rebuildTimelineSymbol,
  ({
    accountModule,
    listRepository,
    timelineRepository,
    timelineNotesCacheRepository,
  }) =>
    new RebuildTimelineService(
      accountModule,
      listRepository,
      timelineRepository,
      timelineNotesCacheRepository,
    ),
  {
    accountModule: accountModuleFacadeSymbol,
    listRepository: listRepoSymbol,
    timelineRepository: timelineRepoSymbol,
    timelineNotesCacheRepository: timelineNotesCacheRepoSymbol,
  },
);
