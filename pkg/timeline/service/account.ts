import { Ether, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import {
  type AccountModuleFacade,
  accountModuleFacadeSymbol,
} from '../../intermodule/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { Note } from '../../notes/model/note.ts';
import {
  type FetchAccountTimelineFilter,
  type TimelineRepository,
  timelineRepoSymbol,
} from '../model/repository.ts';
import {
  type NoteVisibilityService,
  noteVisibilitySymbol,
} from './noteVisibility.ts';

export class AccountTimelineService {
  readonly #accountModule: AccountModuleFacade;
  readonly #noteVisibilityService: NoteVisibilityService;
  readonly #timelineRepository: TimelineRepository;

  constructor(args: {
    accountModule: AccountModuleFacade;
    noteVisibilityService: NoteVisibilityService;
    timelineRepository: TimelineRepository;
  }) {
    this.#accountModule = args.accountModule;
    this.#noteVisibilityService = args.noteVisibilityService;
    this.#timelineRepository = args.timelineRepository;
  }

  async handle(
    principal: Principal<AccountID>,
    targetId: AccountID,
    filter: FetchAccountTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    // NOTE: Without this check, an unknown account is indistinguishable from an account without notes.
    const account = await this.#accountModule.fetchAccount(targetId);
    if (Result.isErr(account)) {
      return account;
    }

    const res = await this.#timelineRepository.getAccountTimeline(
      targetId,
      filter,
    );
    if (Result.isErr(res)) {
      return Result.err(res[1]);
    }

    // NOTE: AccountTimeline not include direct note
    const directFiltered = res[1].filter((v) => v.getVisibility() !== 'DIRECT');
    const filtered = await this.#noteVisibilityService.handle({
      principal,
      notes: directFiltered,
    });

    return Result.ok(filtered);
  }
}
export const accountTimelineSymbol =
  Ether.newEtherSymbol<AccountTimelineService>();
export const accountTimeline = Ether.newEther(
  accountTimelineSymbol,
  (deps) => new AccountTimelineService(deps),
  {
    accountModule: accountModuleFacadeSymbol,
    timelineRepository: timelineRepoSymbol,
    noteVisibilityService: noteVisibilitySymbol,
  },
);
