import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { DirectNote, DirectNoteID } from '../../notes/model/directNote.ts';
import { TimelineCursorsConflictingError } from '../model/errors.ts';
import {
  type ConversationNotesFilter,
  type ConversationRecipient,
  type ConversationRepository,
  conversationRepoSymbol,
} from '../model/repository.ts';
import { TimelineAction, TimelinePolicy } from '../policy/timelinePolicy.ts';

export interface FetchConversationNotesArgs {
  limit: Option.Option<number>;
  /**
   * @description Retrieved from notes before this ID
   */
  beforeID: Option.Option<DirectNoteID>;
  /**
   * @description Retrieved from notes after this ID
   */
  afterID: Option.Option<DirectNoteID>;
}

export class FetchConversationService {
  readonly #conversationRepository: ConversationRepository;
  constructor(conversationRepository: ConversationRepository) {
    this.#conversationRepository = conversationRepository;
  }

  /**
   * @returns {@link ConversationRecipient} - The list of conversation recipients.
   * NOTE:
   * - return value is sorted by the {@link ConversationRecipient.lastSentAt} property (latest -> oldest).
   * - if an account never sent/received direct notes, the return value is an empty array.
   **/
  async fetchConversation(
    principal: Principal<AccountID>,
    accountID: AccountID,
  ): Promise<Result.Result<Error, ConversationRecipient[]>> {
    const authorized = TimelinePolicy.authorize(
      principal,
      TimelineAction.readConversation,
      accountID,
      {},
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    const res = await this.#conversationRepository.findByAccountID(accountID);
    if (Result.isErr(res)) return res;

    return Result.ok(
      Result.unwrap(res).toSorted(
        (a, b) => b.lastSentAt.getTime() - a.lastSentAt.getTime(),
      ),
    );
  }

  /**
   * @description Fetch conversation notes between two accounts
   * @param principal
   * @param accountID The account that owns the conversation
   * @param recipientID The account ID of the conversation partner
   * @param args Optional filter arguments for pagination
   * @returns Array of direct notes in the conversation
   */
  async fetchConversationNotes(
    principal: Principal<AccountID>,
    accountID: AccountID,
    recipientID: AccountID,
    args: FetchConversationNotesArgs = {
      limit: Option.none(),
      beforeID: Option.none(),
      afterID: Option.none(),
    },
  ): Promise<Result.Result<Error, DirectNote[]>> {
    const authorized = TimelinePolicy.authorize(
      principal,
      TimelineAction.readConversation,
      accountID,
      {},
    );
    if (Result.isErr(authorized)) {
      return authorized;
    }

    if (Option.isSome(args.beforeID) && Option.isSome(args.afterID)) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const limit = Option.unwrapOr(20)(args.limit);

    const cursor: ConversationNotesFilter['cursor'] = Option.isSome(
      args.beforeID,
    )
      ? {
          type: 'before',
          id: Option.unwrap(args.beforeID),
        }
      : Option.isSome(args.afterID)
        ? {
            type: 'after',
            id: Option.unwrap(args.afterID),
          }
        : undefined;

    const filter: ConversationNotesFilter = {
      limit,
      cursor,
    };

    return await this.#conversationRepository.findConversationNotes(
      accountID,
      recipientID,
      filter,
    );
  }
}
export const fetchConversationServiceSymbol =
  Ether.newEtherSymbol<FetchConversationService>();
export const fetchConversation = Ether.newEther(
  fetchConversationServiceSymbol,
  ({ conversationRepository }) =>
    new FetchConversationService(conversationRepository),
  {
    conversationRepository: conversationRepoSymbol,
  },
);
