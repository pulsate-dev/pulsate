import { Ether, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { Note } from '../../notes/model/note.ts';
import { timelineModuleLogger } from '../adaptor/logger.ts';
import {
  type FetchHomeTimelineFilter,
  type TimelineNotesCacheRepository,
  type TimelineRepository,
  timelineNotesCacheRepoSymbol,
  timelineRepoSymbol,
} from '../model/repository.ts';
import { TimelineAction, TimelinePolicy } from '../policy/timelinePolicy.ts';
import {
  type RebuildTimelineService,
  rebuildTimelineSymbol,
} from './rebuild.ts';

export class HomeTimelineService {
  readonly #timelineCacheRepository: TimelineNotesCacheRepository;
  readonly #timelineRepository: TimelineRepository;
  readonly #rebuildTimelineService: RebuildTimelineService;
  constructor(
    timelineCacheRepository: TimelineNotesCacheRepository,
    timelineRepository: TimelineRepository,
    rebuildTimelineService: RebuildTimelineService,
  ) {
    this.#timelineCacheRepository = timelineCacheRepository;
    this.#timelineRepository = timelineRepository;
    this.#rebuildTimelineService = rebuildTimelineService;
  }

  // NOTE: A failure is only logged, so that what is left in the cache can still be read.
  async #rebuildIfNotBuilt(accountID: AccountID): Promise<void> {
    const built =
      await this.#timelineCacheRepository.isHomeTimelineBuilt(accountID);
    if (Result.isOk(built) && Result.unwrap(built)) {
      return;
    }
    const rebuilt = Result.isErr(built)
      ? built
      : await this.#rebuildTimelineService.rebuildHome(accountID);
    if (Result.isErr(rebuilt)) {
      timelineModuleLogger.warn(
        'Failed to rebuild home timeline cache',
        Result.unwrapErr(rebuilt),
      );
    }
  }

  async fetchHomeTimeline(
    principal: Principal<AccountID>,
    accountID: AccountID,
    filter: FetchHomeTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    const authorized = TimelinePolicy.authorize(
      principal,
      TimelineAction.readHome,
      accountID,
      {},
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    await this.#rebuildIfNotBuilt(accountID);

    const noteIDsRes =
      await this.#timelineCacheRepository.getHomeTimeline(accountID);
    if (Result.isErr(noteIDsRes)) {
      timelineModuleLogger.warn(
        'Failed to get home timeline cache',
        Result.unwrapErr(noteIDsRes),
      );
      return Result.ok([]);
    }
    const noteIDs = Result.unwrap(noteIDsRes);

    return await this.#timelineRepository.getHomeTimeline(noteIDs, filter);
  }
}
export const homeTimelineSymbol = Ether.newEtherSymbol<HomeTimelineService>();
export const homeTimeline = Ether.newEther(
  homeTimelineSymbol,
  ({ timelineRepository, timelineCacheRepository, rebuildTimelineService }) =>
    new HomeTimelineService(
      timelineCacheRepository,
      timelineRepository,
      rebuildTimelineService,
    ),
  {
    timelineCacheRepository: timelineNotesCacheRepoSymbol,
    timelineRepository: timelineRepoSymbol,
    rebuildTimelineService: rebuildTimelineSymbol,
  },
);
