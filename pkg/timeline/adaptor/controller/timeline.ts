import type { z } from '@hono/zod-openapi';
import { Result } from '@mikuroxina/mini-fn';

import type { Account, AccountID } from '../../../accounts/model/account.ts';
import type { Medium } from '../../../drive/model/medium.ts';
import type { AccountModuleFacade } from '../../../intermodule/account.ts';
import type { NoteModuleFacade } from '../../../intermodule/note.ts';
import type { Principal } from '../../../internal/policy/principal.ts';
import type { Note, NoteID } from '../../../notes/model/note.ts';
import type { Reaction } from '../../../notes/model/reaction.ts';
import type { RenoteStatus } from '../../../notes/model/renoteStatus.ts';
import type { ListID } from '../../model/list.ts';
import type { AccountTimelineService } from '../../service/account.ts';
import type { AppendListMemberService } from '../../service/appendMember.ts';
import type { CreateListService } from '../../service/createList.ts';
import type { DeleteListService } from '../../service/deleteList.ts';
import type { EditListService } from '../../service/editList.ts';
import type { FetchBookmarkService } from '../../service/fetchBookmark.ts';
import type { FetchConversationService } from '../../service/fetchConversation.ts';
import type { FetchListService } from '../../service/fetchList.ts';
import type { FetchListMemberService } from '../../service/fetchMember.ts';
import type { HomeTimelineService } from '../../service/home.ts';
import type { ListTimelineService } from '../../service/list.ts';
import type { PublicTimelineService } from '../../service/public.ts';
import type { RemoveListMemberService } from '../../service/removeMember.ts';
import type {
  NoteWithAdditionalData,
  TimelinePresenter,
} from '../presenter/timeline.ts';
import type {
  AccountTimelineParamsSchema,
  CreateListRequestSchema,
  CreateListResponseSchema,
  EditListRequestSchema,
  EditListResponseSchema,
  FetchListResponseSchema,
  GetAccountTimelineResponseSchema,
  GetConversationsResponseSchema,
  GetHomeTimelineResponseSchema,
  GetListMemberResponseSchema,
  GetListTimelineResponseSchema,
  GetPublicTimelineResponseSchema,
  ListIDParamsSchema,
  ListMemberRequestSchema,
  TimelineFilterQuerySchema,
} from '../validator/timeline.ts';

export class TimelineController {
  readonly #accountTimelineService: AccountTimelineService;
  readonly #accountModule: AccountModuleFacade;
  readonly #createListService: CreateListService;
  readonly #editListService: EditListService;
  readonly #fetchListService: FetchListService;
  readonly #deleteListService: DeleteListService;
  readonly #fetchMemberService: FetchListMemberService;
  readonly #listTimelineService: ListTimelineService;
  readonly #noteModule: NoteModuleFacade;
  readonly #timelinePresenter: TimelinePresenter;
  readonly #homeTimeline: HomeTimelineService;
  readonly #appendListMemberService: AppendListMemberService;
  readonly #removeListMemberService: RemoveListMemberService;
  readonly #fetchBookmarkTimelineService: FetchBookmarkService;
  readonly #fetchConversationService: FetchConversationService;
  readonly #publicTimelineService: PublicTimelineService;

  constructor(args: {
    accountTimelineService: AccountTimelineService;
    accountModule: AccountModuleFacade;
    createListService: CreateListService;
    editListService: EditListService;
    fetchListService: FetchListService;
    deleteListService: DeleteListService;
    fetchMemberService: FetchListMemberService;
    listTimelineService: ListTimelineService;
    noteModule: NoteModuleFacade;
    timelinePresenter: TimelinePresenter;
    homeTimeline: HomeTimelineService;
    appendListMemberService: AppendListMemberService;
    removeListMemberService: RemoveListMemberService;
    fetchBookmarkTimelineService: FetchBookmarkService;
    fetchConversationService: FetchConversationService;
    publicTimelineService: PublicTimelineService;
  }) {
    this.#accountTimelineService = args.accountTimelineService;
    this.#accountModule = args.accountModule;
    this.#createListService = args.createListService;
    this.#editListService = args.editListService;
    this.#fetchListService = args.fetchListService;
    this.#deleteListService = args.deleteListService;
    this.#fetchMemberService = args.fetchMemberService;
    this.#listTimelineService = args.listTimelineService;
    this.#noteModule = args.noteModule;
    this.#timelinePresenter = args.timelinePresenter;
    this.#homeTimeline = args.homeTimeline;
    this.#appendListMemberService = args.appendListMemberService;
    this.#removeListMemberService = args.removeListMemberService;
    this.#fetchBookmarkTimelineService = args.fetchBookmarkTimelineService;
    this.#fetchConversationService = args.fetchConversationService;
    this.#publicTimelineService = args.publicTimelineService;
  }

  async #getNoteAdditionalData(
    notes: readonly Note[],
  ): Promise<Result.Result<Error, NoteWithAdditionalData[]>> {
    const accountData = await this.#accountModule.fetchAccounts(
      notes.map((v) => v.getAuthorID()),
    );
    if (Result.isErr(accountData)) {
      return accountData;
    }
    const accounts = Result.unwrap(accountData);
    const accountsMap = new Map<AccountID, Account>(
      accounts.map((v) => [v.getID(), v]),
    );

    const headerAvatarImagesRes =
      await this.#accountModule.fetchAccountAvatarHeaders(
        accounts.map((v) => v.getID()),
      );
    if (Result.isErr(headerAvatarImagesRes)) {
      return headerAvatarImagesRes;
    }
    const headerAvatarImages = Result.unwrap(headerAvatarImagesRes);

    const followCounts = new Map<
      AccountID,
      { following: number; followers: number }
    >();
    for (const id of accountsMap.keys()) {
      const followCountRes = await this.#accountModule.fetchFollowCount(id);
      const followCount = Result.unwrapOr({ following: 0, followers: 0 })(
        followCountRes,
      );
      followCounts.set(id, followCount);
    }

    const attachmentsMap = new Map<NoteID, Medium[]>();
    const reactionsMap = new Map<NoteID, Reaction[]>();
    for (const v of notes) {
      const attachmentsRes = await this.#noteModule.fetchAttachments(v.getID());
      attachmentsMap.set(v.getID(), Result.unwrap(attachmentsRes));
      const reactionsRes = await this.#noteModule.fetchReactions(v.getID());
      reactionsMap.set(v.getID(), Result.unwrap(reactionsRes));
    }

    return Result.ok(
      notes
        .filter((v) => accountsMap.has(v.getAuthorID()))
        .map((note) => {
          // biome-ignore lint/style/noNonNullAssertion: This variable is safe because it is filtered by the above filter.
          const author = accountsMap.get(note.getAuthorID())!;
          const { headerURL, avatarURL } = headerAvatarImages.get(
            author.getID(),
          ) ?? {
            avatarURL: '',
            headerURL: '',
          };
          const followCount = followCounts.get(author.getID()) ?? {
            following: 0,
            followers: 0,
          };

          return {
            note,
            author,
            reactions: reactionsMap.get(note.getID()) ?? [],
            attachments: attachmentsMap.get(note.getID()) ?? [],
            avatar: avatarURL,
            header: headerURL,
            followCount: {
              followed: followCount.followers,
              following: followCount.following,
            },
          };
        }),
    );
  }

  async #fetchRenoteStatuses(
    viewerID: AccountID | undefined,
    noteIDs: readonly NoteID[],
  ): Promise<RenoteStatus[]> {
    if (viewerID === undefined) {
      return [];
    }
    return await this.#noteModule.fetchRenoteStatus(viewerID, noteIDs);
  }

  async #presentNotes(notes: readonly Note[], viewerID?: AccountID) {
    const dataRes = await this.#getNoteAdditionalData(notes);
    if (Result.isErr(dataRes)) {
      return dataRes;
    }
    const data = Result.unwrap(dataRes);

    const renoteStatuses = await this.#fetchRenoteStatuses(
      viewerID,
      data.map(({ note }) => note.getID()),
    );

    return Result.ok(
      this.#timelinePresenter.presentNotes(data, renoteStatuses),
    );
  }

  async getHomeTimeline(
    actorID: AccountID,
    query: z.infer<typeof TimelineFilterQuerySchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetHomeTimelineResponseSchema>>
  > {
    const res = await this.#homeTimeline.fetchHomeTimeline(actorID, {
      hasAttachment: query.has_attachment,
      noNsfw: query.no_nsfw,
      beforeId: query.before_id as NoteID | undefined,
      afterId: query.after_id as NoteID | undefined,
    });
    if (Result.isErr(res)) {
      return res;
    }
    return await this.#presentNotes(Result.unwrap(res), actorID);
  }

  async getAccountTimeline(
    actorID: AccountID,
    { id }: z.infer<typeof AccountTimelineParamsSchema>,
    query: z.infer<typeof TimelineFilterQuerySchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetAccountTimelineResponseSchema>>
  > {
    const res = await this.#accountTimelineService.handle(id as AccountID, {
      id: actorID,
      hasAttachment: query.has_attachment,
      noNsfw: query.no_nsfw,
      beforeId: query.before_id as NoteID,
      afterId: query.after_id as NoteID,
    });
    if (Result.isErr(res)) {
      return res;
    }
    return await this.#presentNotes(Result.unwrap(res), actorID);
  }

  async getListTimeline(
    actorID: AccountID,
    { id }: z.infer<typeof ListIDParamsSchema>,
    query: z.infer<typeof TimelineFilterQuerySchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetListTimelineResponseSchema>>
  > {
    const notesRes = await this.#listTimelineService.handle(id as ListID, {
      hasAttachment: query.has_attachment,
      noNsfw: query.no_nsfw,
      beforeId: query.before_id as NoteID,
      afterId: query.after_id as NoteID,
    });
    if (Result.isErr(notesRes)) {
      return notesRes;
    }
    return await this.#presentNotes(Result.unwrap(notesRes), actorID);
  }

  async createList(
    ownerID: AccountID,
    body: z.infer<typeof CreateListRequestSchema>,
  ): Promise<Result.Result<Error, z.infer<typeof CreateListResponseSchema>>> {
    const res = await this.#createListService.handle(
      body.title,
      body.public,
      ownerID,
    );
    if (Result.isErr(res)) {
      return res;
    }

    const unwrapped = Result.unwrap(res);
    return Result.ok({
      id: unwrapped.getId(),
      title: unwrapped.getTitle(),
      public: unwrapped.isPublic(),
    });
  }

  async editList(
    { id }: z.infer<typeof ListIDParamsSchema>,
    data: z.infer<typeof EditListRequestSchema>,
  ): Promise<Result.Result<Error, z.infer<typeof EditListResponseSchema>>> {
    if (data.title) {
      const res = await this.#editListService.editTitle(
        id as ListID,
        data.title,
      );

      if (Result.isErr(res)) {
        return res;
      }
    }

    if (data.public !== undefined) {
      const res = await this.#editListService.editPublicity(
        id as ListID,
        data.public ? 'PUBLIC' : 'PRIVATE',
      );

      if (Result.isErr(res)) {
        return res;
      }
    }

    const res = await this.#fetchListService.handle(id as ListID);

    if (Result.isErr(res)) {
      return res;
    }

    const list = Result.unwrap(res);

    return Result.ok({
      id: list.getId(),
      title: list.getTitle(),
      public: list.isPublic(),
    });
  }

  async fetchList({
    id,
  }: z.infer<typeof ListIDParamsSchema>): Promise<
    Result.Result<Error, z.infer<typeof FetchListResponseSchema>>
  > {
    const res = await this.#fetchListService.handle(id as ListID);
    if (Result.isErr(res)) {
      return res;
    }

    const unwrapped = Result.unwrap(res);

    return Result.ok({
      id: unwrapped.getId(),
      title: unwrapped.getTitle(),
      public: unwrapped.isPublic(),
    });
  }

  async deleteList({
    id,
  }: z.infer<typeof ListIDParamsSchema>): Promise<Result.Result<Error, void>> {
    return await this.#deleteListService.handle(id as ListID);
  }

  async getListMembers({
    id,
  }: z.infer<typeof ListIDParamsSchema>): Promise<
    Result.Result<Error, z.infer<typeof GetListMemberResponseSchema>>
  > {
    const accounts = await this.#fetchMemberService.handle(id as ListID);
    if (Result.isErr(accounts)) {
      return accounts;
    }

    const unwrapped = Result.unwrap(accounts);
    const res = unwrapped.map((v) => {
      return {
        id: v.getID(),
        name: v.getName(),
        nickname: v.getNickname(),
        // ToDo: fill avatar URL
        avatar: '',
      };
    });

    return Result.ok({ assignees: res });
  }

  async appendListMember(
    actorID: AccountID,
    { id }: z.infer<typeof ListIDParamsSchema>,
    { account_id }: z.infer<typeof ListMemberRequestSchema>,
  ): Promise<Result.Result<Error, void>> {
    return this.#appendListMemberService.handle(
      id as ListID,
      account_id as AccountID,
      actorID,
    );
  }

  async removeListMember(
    actorID: AccountID,
    { id }: z.infer<typeof ListIDParamsSchema>,
    { account_id }: z.infer<typeof ListMemberRequestSchema>,
  ): Promise<Result.Result<Error, void>> {
    return this.#removeListMemberService.handle(
      id as ListID,
      account_id as AccountID,
      actorID,
    );
  }

  async getBookmarkTimeline(
    accountID: AccountID,
    query: z.infer<typeof TimelineFilterQuerySchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetAccountTimelineResponseSchema>>
  > {
    const res =
      await this.#fetchBookmarkTimelineService.fetchBookmarkByAccountID(
        accountID,
        {
          hasAttachment: query.has_attachment,
          noNsfw: query.no_nsfw,
          beforeId: query.before_id as NoteID,
          afterId: query.after_id as NoteID,
        },
      );
    if (Result.isErr(res)) {
      return res;
    }

    const noteIDs = Result.unwrap(res);

    const notesRes =
      await this.#fetchBookmarkTimelineService.fetchBookmarkNotes(noteIDs);
    if (Result.isErr(notesRes)) {
      return notesRes;
    }

    return await this.#presentNotes(Result.unwrap(notesRes), accountID);
  }

  async getConversations(
    accountID: AccountID,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetConversationsResponseSchema>>
  > {
    const res =
      await this.#fetchConversationService.fetchConversation(accountID);
    if (Result.isErr(res)) {
      return res;
    }
    const conversations = Result.unwrap(res);

    const accountRes = await this.#accountModule.fetchAccounts(
      conversations.map((value) => value.id),
    );
    if (Result.isErr(accountRes)) {
      return accountRes;
    }
    const account = Result.unwrap(accountRes);

    const accountProfileImagesRes =
      await this.#accountModule.fetchAccountAvatarHeaders(
        conversations.map((value) => value.id),
      );
    if (Result.isErr(accountProfileImagesRes)) {
      return accountProfileImagesRes;
    }
    const accountProfileImages = Result.unwrap(accountProfileImagesRes);
    const accountsMap = new Map(account.map((v) => [v.getID(), v]));

    return Result.ok(
      conversations.map((v) => {
        const recipient = accountsMap.get(v.id);
        if (!recipient) {
          throw new Error('Account not found');
        }

        return {
          updatedAt: v.lastSentAt.toUTCString(),
          account: {
            id: recipient.getID(),
            name: recipient.getName(),
            nickname: recipient.getNickname(),
            avatar:
              accountProfileImages.get(recipient.getID())?.avatarURL ?? '',
            header:
              accountProfileImages.get(recipient.getID())?.headerURL ?? '',
          },
        };
      }),
    );
  }

  async getPublicTimeline(
    principal: Principal<AccountID>,
    query: z.infer<typeof TimelineFilterQuerySchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetPublicTimelineResponseSchema>>
  > {
    const res = await this.#publicTimelineService.fetchPublicTimeline({
      hasAttachment: query.has_attachment,
      noNsfw: query.no_nsfw,
      beforeId: query.before_id as NoteID | undefined,
      afterId: query.after_id as NoteID | undefined,
    });
    if (Result.isErr(res)) {
      return res;
    }
    return await this.#presentNotes(
      Result.unwrap(res),
      principal.kind === 'account' ? principal.accountId : undefined,
    );
  }
}
