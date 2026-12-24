import { Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../../accounts/model/account.ts';
import type { AccountModuleFacade } from '../../../intermodule/account.ts';
import type { EventHandler } from '../../../internal/event/mod.ts';
import type { AnyDomainEvent } from '../../../internal/event/type.ts';
import type { TimelineNotesCacheRepository } from '../../model/repository.ts';

/** Deletes the timeline of an account that was frozen. */
export class AccountEventHandler {
  readonly #accountModule: AccountModuleFacade;
  readonly #timelineCacheRepository: TimelineNotesCacheRepository;

  constructor(args: {
    accountModule: AccountModuleFacade;
    timelineCacheRepository: TimelineNotesCacheRepository;
  }) {
    this.#accountModule = args.accountModule;
    this.#timelineCacheRepository = args.timelineCacheRepository;
  }

  handle: EventHandler = async (event: AnyDomainEvent) => {
    if (event.eventName !== 'account.admin.frozen') {
      return Result.ok(undefined);
    }
    const accountID = event.target as AccountID;

    // A new durable consumer receives past events, too, and accounts frozen in the past may have been unfrozen.
    if (Result.isOk(await this.#accountModule.fetchAccount(accountID))) {
      return Result.ok(undefined);
    }
    return this.#timelineCacheRepository.deleteHomeTimeline(accountID);
  };
}
