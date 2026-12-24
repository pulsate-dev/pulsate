import { Ether, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import type { AccountModuleFacade } from '../../intermodule/account.ts';
import { NoteVisibilityInvalidError } from '../../notes/model/errors.ts';
import type { Note, NoteID } from '../../notes/model/note.ts';
import {
  TimelineCacheNotFoundError,
  TimelineInternalError,
} from '../model/errors.ts';
import type { ListID } from '../model/list.ts';
import {
  TIMELINE_CACHE_LIMIT,
  type TimelineNotesCacheRepository,
  timelineNotesCacheRepoSymbol,
} from '../model/repository.ts';
import type { FetchSubscribedListService } from './fetchSubscribed.ts';
import type { NoteVisibilityService } from './noteVisibility.ts';

export class PushTimelineService {
  readonly #accountModule: AccountModuleFacade;
  readonly #noteVisibility: NoteVisibilityService;
  readonly #timelineNotesCacheRepository: TimelineNotesCacheRepository;
  readonly #fetchSubscribedListService: FetchSubscribedListService;
  readonly #TIMELINE_CACHE_LIMIT: number;
  constructor(
    accountModule: AccountModuleFacade,
    noteVisibility: NoteVisibilityService,
    timelineNotesCacheRepository: TimelineNotesCacheRepository,
    fetchSubscribedListService: FetchSubscribedListService,
    /**
     * @description Limit length of timeline caches
     * @private
     */
    timelineCacheLimit = TIMELINE_CACHE_LIMIT,
  ) {
    this.#accountModule = accountModule;
    this.#noteVisibility = noteVisibility;
    this.#timelineNotesCacheRepository = timelineNotesCacheRepository;
    this.#fetchSubscribedListService = fetchSubscribedListService;
    this.#TIMELINE_CACHE_LIMIT = timelineCacheLimit;
  }

  // NOTE: There is no cache until the first note is pushed to it, so a missing one has nothing to trim.
  #ignoreMissingCache(
    failure: Result.Result<Error, NoteID[]> & Result.Err<Error>,
  ): Result.Result<Error, void> {
    return Result.unwrapErr(failure) instanceof TimelineCacheNotFoundError
      ? Result.ok(undefined)
      : failure;
  }

  /**
   * @description Check the number of cached timelines and delete old ones if the limit is reached
   * @private
   */
  private async timelineLimitCheck<T extends 'home' | 'list'>(
    timelineType: T,
    timelineID: T extends 'home' ? AccountID : ListID,
  ): Promise<Result.Result<Error, void>> {
    if (timelineType === 'home') {
      const timelineRes =
        await this.#timelineNotesCacheRepository.getHomeTimeline(
          timelineID as AccountID,
        );
      if (Result.isErr(timelineRes)) {
        return this.#ignoreMissingCache(timelineRes);
      }
      const timeline = Result.unwrap(timelineRes);
      if (timeline.length >= this.#TIMELINE_CACHE_LIMIT) {
        const oldNotes = timeline.slice(this.#TIMELINE_CACHE_LIMIT - 1);
        return this.#timelineNotesCacheRepository.deleteNotesFromHomeTimeline(
          timelineID as AccountID,
          oldNotes,
        );
      }
      return Result.ok(undefined);
    }

    if (timelineType === 'list') {
      const timelineRes =
        await this.#timelineNotesCacheRepository.getListTimeline(
          timelineID as ListID,
        );
      if (Result.isErr(timelineRes)) {
        return this.#ignoreMissingCache(timelineRes);
      }
      const timeline = Result.unwrap(timelineRes);
      if (timeline.length >= this.#TIMELINE_CACHE_LIMIT) {
        const oldNotes = timeline.slice(this.#TIMELINE_CACHE_LIMIT - 1);

        return this.#timelineNotesCacheRepository.deleteNotesFromListTimeline(
          timelineID as ListID,
          oldNotes,
        );
      }

      return Result.ok(undefined);
    }
    return Result.err(
      new TimelineInternalError('Unknown timeline type', { cause: null }),
    );
  }

  /**
   * @description Push note to home timeline
   * @param note to be pushed
   * */
  async handle(note: Note): Promise<Result.Result<Error, void>> {
    const home = await this.pushToHomeTimeline(note);
    if (Result.isErr(home)) {
      return home;
    }

    return await this.pushToList(note);
  }

  private async pushToHomeTimeline(
    note: Note,
  ): Promise<Result.Result<Error, void>> {
    const followers = await this.#accountModule.fetchFollowers(
      note.getAuthorID(),
    );
    if (Result.isErr(followers)) {
      return followers;
    }
    // NOTE: The author also sees the note in their own home timeline.
    const recipientIDs = [
      ...Result.unwrap(followers).map((v) => v.id),
      note.getAuthorID(),
    ];

    for (const id of recipientIDs) {
      const checkRes = await this.timelineLimitCheck('home', id);
      if (Result.isErr(checkRes)) {
        return checkRes;
      }
    }

    // ToDo: bulk insert
    const res = await Promise.all(
      recipientIDs.map((id) =>
        this.#timelineNotesCacheRepository.addNotesToHomeTimeline(id, [note]),
      ),
    );
    return res.find(Result.isErr) ?? Result.ok(undefined);
  }

  /**
   * @description push note to List timeline
   * @param note
   */
  private async pushToList(note: Note): Promise<Result.Result<Error, void>> {
    const lists = await this.#fetchSubscribedListService.handle(
      note.getAuthorID(),
    );
    if (Result.isErr(lists)) {
      return lists;
    }
    const unwrappedLists = Result.unwrap(lists);

    /*
    PUBLIC, HOME: OK
    FOLLOWERS: reject
     */
    const visible = await this.#noteVisibility.isVisibleNoteInList({
      accountID: note.getAuthorID(),
      note,
    });
    if (!visible) {
      return Result.err(
        new NoteVisibilityInvalidError('Note invisible', { cause: null }),
      );
    }

    for (const v of unwrappedLists) {
      const checkRes = await this.timelineLimitCheck('list', v);
      if (Result.isErr(checkRes)) {
        return checkRes;
      }
    }

    const res = await Promise.all(
      unwrappedLists.map((v) => {
        return this.#timelineNotesCacheRepository.addNotesToList(v, [note]);
      }),
    );
    return res.find(Result.isErr) ?? Result.ok(undefined);
  }
}

export const pushTimelineSymbol = Ether.newEtherSymbol<PushTimelineService>();
export const pushTimeline = Ether.newEther(
  pushTimelineSymbol,
  ({
    accountModule,
    noteVisibility,
    timelineNotesCacheRepository,
    fetchSubscribedListService,
  }) =>
    new PushTimelineService(
      accountModule,
      noteVisibility,
      timelineNotesCacheRepository,
      fetchSubscribedListService,
    ),
  {
    accountModule: Ether.newEtherSymbol<AccountModuleFacade>(),
    noteVisibility: Ether.newEtherSymbol<NoteVisibilityService>(),
    timelineNotesCacheRepository: timelineNotesCacheRepoSymbol,
    fetchSubscribedListService:
      Ether.newEtherSymbol<FetchSubscribedListService>(),
  },
);
