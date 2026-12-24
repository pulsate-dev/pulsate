import { Ether, Result } from '@mikuroxina/mini-fn';
import type { Note } from '../../notes/model/note.ts';
import { timelineModuleLogger } from '../adaptor/logger.ts';
import type { ListID } from '../model/list.ts';
import {
  type FetchListTimelineFilter,
  type TimelineNotesCacheRepository,
  type TimelineRepository,
  timelineNotesCacheRepoSymbol,
  timelineRepoSymbol,
} from '../model/repository.ts';
import {
  type RebuildTimelineService,
  rebuildTimelineSymbol,
} from './rebuild.ts';

export class ListTimelineService {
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
  async #rebuildIfNotBuilt(listID: ListID): Promise<void> {
    const built =
      await this.#timelineCacheRepository.isListTimelineBuilt(listID);
    if (Result.isOk(built) && Result.unwrap(built)) {
      return;
    }
    const rebuilt = Result.isErr(built)
      ? built
      : await this.#rebuildTimelineService.rebuildList(listID);
    if (Result.isErr(rebuilt)) {
      timelineModuleLogger.warn(
        'Failed to rebuild list timeline cache',
        Result.unwrapErr(rebuilt),
      );
    }
  }

  /**
   * @description Fetch list timeline notes
   * @param listID ID of the list
   * @param filter Filter for fetching notes
   * @returns Note[] list of notes, sorted by CreatedAt descending
   */
  async handle(
    listID: ListID,
    filter: FetchListTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    await this.#rebuildIfNotBuilt(listID);

    const cachedNotesRes =
      await this.#timelineCacheRepository.getListTimeline(listID);
    if (Result.isErr(cachedNotesRes)) {
      timelineModuleLogger.warn(
        'Failed to get list timeline cache',
        Result.unwrapErr(cachedNotesRes),
      );
      return Result.ok([]);
    }
    const cachedNotes = Result.unwrap(cachedNotesRes);

    return await this.#timelineRepository.fetchListTimeline(
      cachedNotes,
      filter,
    );
  }
}
export const listTimelineSymbol = Ether.newEtherSymbol<ListTimelineService>();
export const listTimeline = Ether.newEther(
  listTimelineSymbol,
  ({ timelineCacheRepo, timelineRepo, rebuildTimelineService }) =>
    new ListTimelineService(
      timelineCacheRepo,
      timelineRepo,
      rebuildTimelineService,
    ),
  {
    timelineCacheRepo: timelineNotesCacheRepoSymbol,
    timelineRepo: timelineRepoSymbol,
    rebuildTimelineService: rebuildTimelineSymbol,
  },
);
