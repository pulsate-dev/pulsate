import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../../accounts/model/account.ts';
import { AccountNotFoundError } from '../../../accounts/model/errors.ts';
import type { prismaClient } from '../../../adaptors/prisma.ts';
import { Prisma, type PrismaClient } from '../../../adaptors/prisma/client.ts';
import {
  DirectNote,
  type DirectNoteID,
} from '../../../notes/model/directNote.ts';
import {
  Note,
  type NoteID,
  type NoteVisibility,
} from '../../../notes/model/note.ts';
import {
  ListNotFoundError,
  TimelineCursorsConflictingError,
  TimelineInternalError,
} from '../../model/errors.ts';
import { List, type ListID } from '../../model/list.ts';
import {
  type BookmarkTimelineFilter,
  type BookmarkTimelineRepository,
  bookmarkTimelineRepoSymbol,
  type ConversationNotesFilter,
  type ConversationRecipient,
  type ConversationRepository,
  conversationRepoSymbol,
  type FetchAccountTimelineFilter,
  type FetchHomeTimelineFilter,
  type FetchLatestNotesFilter,
  type FetchListTimelineFilter,
  type ListRepository,
  listRepoSymbol,
  type TimelineRepository,
  timelineRepoSymbol,
} from '../../model/repository.ts';

export class PrismaTimelineRepository implements TimelineRepository {
  readonly #TIMELINE_NOTE_LIMIT = 20;
  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  private buildCursorFilter(
    filter: Pick<FetchHomeTimelineFilter, 'beforeId' | 'afterId'>,
    limit: number = this.#TIMELINE_NOTE_LIMIT,
  ) {
    return {
      orderBy: {
        createdAt: 'desc',
      } as const,
      ...(filter.beforeId
        ? {
            cursor: {
              id: filter.beforeId,
            },
            skip: 1,
          }
        : {}),
      ...(filter.afterId
        ? {
            cursor: {
              id: filter.afterId,
            },
            skip: 1,
          }
        : {}),
      take: filter.afterId ? -limit : limit,
    };
  }

  private buildAttachmentFilter({
    hasAttachment,
    noNsfw,
  }: Pick<
    FetchHomeTimelineFilter,
    'hasAttachment' | 'noNsfw'
  >): Prisma.NoteWhereInput[] {
    const inputs: Prisma.NoteWhereInput[] = [];
    if (hasAttachment) {
      inputs.push({ noteAttachment: { some: { deletedAt: null } } });
    }
    if (noNsfw) {
      inputs.push({
        noteAttachment: {
          none: { deletedAt: null, medium: { nsfw: true } },
        },
      });
    }
    return inputs;
  }

  private deserialize(
    data: Awaited<ReturnType<PrismaClient['note']['findMany']> & {}>,
  ): Note[] {
    return data.map((v) => {
      const visibility = (): NoteVisibility => {
        switch (v.visibility) {
          case 0:
            return 'PUBLIC';
          case 1:
            return 'HOME';
          case 2:
            return 'FOLLOWERS';
          case 3:
            return 'DIRECT';
          default:
            throw new Error('Invalid Visibility');
        }
      };
      return Note.reconstruct({
        id: v.id as NoteID,
        content: v.text,
        authorID: v.authorId as AccountID,
        createdAt: v.createdAt,
        deletedAt: !v.deletedAt ? Option.none() : Option.some(v.deletedAt),
        contentsWarningComment: v.contentsWarningComment,
        originalNoteID: !v.renoteId
          ? Option.none()
          : Option.some(v.renoteId as NoteID),
        attachmentFileID: [],
        // ToDo: add SendTo field to db schema
        sendTo: Option.none(),
        updatedAt: Option.none(),
        visibility: visibility() as NoteVisibility,
      });
    });
  }

  async getAccountTimeline(
    accountId: AccountID,
    filter: FetchAccountTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    if (filter.afterId && filter.beforeId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const accountNotes = await this.#prisma.note.findMany({
      where: {
        authorId: accountId,
        deletedAt: null,
        AND: this.buildAttachmentFilter(filter),
      },
      ...this.buildCursorFilter(filter),
    });

    return Result.ok(this.deserialize(accountNotes));
  }

  async getHomeTimeline(
    noteIDs: readonly NoteID[],
    filter: FetchHomeTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    if (filter.beforeId && filter.afterId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const homeNotes = await this.#prisma.note.findMany({
      where: {
        id: {
          in: noteIDs as NoteID[],
        },
        deletedAt: null,
        AND: this.buildAttachmentFilter(filter),
      },
      ...this.buildCursorFilter(filter),
    });

    return Result.ok(this.deserialize(homeNotes));
  }

  async getPublicTimeline(
    filter: FetchHomeTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    if (filter.afterId && filter.beforeId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const publicNotes = await this.#prisma.note.findMany({
      where: {
        visibility: 0, // NOTE: PUBLIC
        deletedAt: null,
        AND: this.buildAttachmentFilter(filter),
      },
      ...this.buildCursorFilter(filter),
    });

    return Result.ok(this.deserialize(publicNotes));
  }

  async fetchLatestNotes({
    authorIDs,
    includeFollowersNotes,
    limit,
  }: FetchLatestNotesFilter): Promise<Result.Result<Error, Note[]>> {
    // NOTE: 0: PUBLIC, 1: HOME, 2: FOLLOWERS
    const visibilities = includeFollowersNotes ? [0, 1, 2] : [0, 1];
    try {
      const notes = await this.#prisma.note.findMany({
        where: {
          // NOTE: prisma requires non-readonly Array in here
          authorId: { in: authorIDs as AccountID[] },
          visibility: { in: visibilities },
          deletedAt: null,
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return Result.ok(this.deserialize(notes));
    } catch (e) {
      return Result.err(
        new TimelineInternalError('failed to fetch notes', { cause: e }),
      );
    }
  }

  async fetchListTimeline(
    noteIDs: readonly NoteID[],
    filter: FetchListTimelineFilter,
  ): Promise<Result.Result<Error, Note[]>> {
    if (filter.beforeId && filter.afterId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const listNotes = await this.#prisma.note.findMany({
      where: {
        id: {
          // NOTE: prisma requires non-readonly Array in here
          in: noteIDs as NoteID[],
        },
        deletedAt: null,
        AND: this.buildAttachmentFilter(filter),
      },
      ...this.buildCursorFilter(filter),
    });
    return Result.ok(this.deserialize(listNotes));
  }
}

export const prismaTimelineRepo = (client: PrismaClient) =>
  Ether.newEther(
    timelineRepoSymbol,
    () => new PrismaTimelineRepository(client),
  );

type DeserializeListArgs =
  | (Awaited<ReturnType<typeof prismaClient.list.findUnique>> & {
      listMember: {
        memberId: string;
      }[];
    })
  | null;

export class PrismaListRepository implements ListRepository {
  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  private parsePrismaError(e: unknown): Error {
    // NOTE: cf. prisma error reference: https://www.prisma.io/docs/orm/reference/error-reference
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      const NOT_FOUND_ERROR_CODE = ['P2001', 'P2015', 'P2018', 'P2025'];
      if (NOT_FOUND_ERROR_CODE.includes(e.code)) {
        return new ListNotFoundError(e.message, { cause: e });
      }
      return new TimelineInternalError(e.message, { cause: e });
    }
    return new TimelineInternalError('unknown error', { cause: e });
  }

  private deserialize(data: DeserializeListArgs): List {
    if (!data) {
      throw new Error('Invalid List Data');
    }
    return List.reconstruct({
      id: data.id as ListID,
      title: data.title,
      ownerId: data.accountId as AccountID,
      publicity: data.visibility === 1 ? 'PUBLIC' : 'PRIVATE',
      createdAt: data.createdAt,
      // ToDo: fill here
      memberIds: data.listMember.map((v) => v.memberId as AccountID),
    });
  }

  private serializeVisibility(isPublic: boolean): number {
    // NOTE: private: 0, public: 1
    return isPublic ? 1 : 0;
  }

  async create(list: List): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.list.create({
        data: {
          id: list.getId(),
          title: list.getTitle(),
          visibility: this.serializeVisibility(list.isPublic()),
          account: {
            connect: {
              id: list.getOwnerId(),
            },
          },
          createdAt: list.getCreatedAt(),
        },
      });
    } catch (e) {
      return Result.err(this.parsePrismaError(e));
    }
    return Result.ok(undefined);
  }

  async fetchListsByOwnerId(
    ownerId: AccountID,
  ): Promise<Result.Result<Error, List[]>> {
    try {
      const res = await this.#prisma.list.findMany({
        where: {
          accountId: ownerId,
          deletedAt: null,
        },
        orderBy: {
          createdAt: 'desc',
        },
        include: {
          listMember: {
            where: {
              deletedAt: null,
            },
            select: {
              memberId: true,
            },
          },
        },
      });
      return Result.ok(res.map((v) => this.deserialize(v)));
    } catch (e) {
      return Result.err(this.parsePrismaError(e));
    }
  }

  async fetchList(listId: ListID): Promise<Result.Result<Error, List>> {
    try {
      const res = await this.#prisma.list.findUnique({
        where: {
          id: listId,
          deletedAt: null,
        },
        include: {
          listMember: {
            where: {
              deletedAt: null,
            },
            select: {
              memberId: true,
            },
          },
        },
      });
      if (!res) {
        return Result.err(
          new ListNotFoundError('List not found', { cause: { listId } }),
        );
      }
      return Result.ok(this.deserialize(res));
    } catch (e) {
      return Result.err(this.parsePrismaError(e));
    }
  }

  async fetchListMembers(
    listId: ListID,
  ): Promise<Result.Result<Error, AccountID[]>> {
    try {
      const res = await this.#prisma.listMember.findMany({
        where: {
          listId: listId,
          deletedAt: null,
        },
      });

      if (!res) {
        return Result.err(new Error('List member not found'));
      }
      return Result.ok(res.map((v) => v.memberId as AccountID));
    } catch (e) {
      return Result.err(this.parsePrismaError(e));
    }
  }

  async fetchListsByMemberAccountID(
    accountID: AccountID,
  ): Promise<Result.Result<Error, List[]>> {
    try {
      const res = await this.#prisma.list.findMany({
        where: {
          deletedAt: null,
          listMember: {
            some: {
              memberId: accountID,
              deletedAt: null,
            },
          },
        },
        include: {
          listMember: {
            where: {
              deletedAt: null,
            },
            select: {
              memberId: true,
            },
          },
        },
      });

      return Result.ok(res.map((v) => this.deserialize(v)));
    } catch (e) {
      return Result.err(this.parsePrismaError(e));
    }
  }

  async edit(list: List): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.list.update({
        where: {
          id: list.getId(),
        },
        data: {
          title: list.getTitle(),
          visibility: this.serializeVisibility(list.isPublic()),
        },
      });

      return Result.ok(undefined);
    } catch (e) {
      return Result.err(this.parsePrismaError(e));
    }
  }

  async deleteById(listId: ListID): Promise<Result.Result<Error, void>> {
    try {
      // NOTE: delete list
      await this.#prisma.list.updateMany({
        where: {
          id: listId,
        },
        data: {
          deletedAt: new Date(),
        },
      });
      // NOTE: then delete list members
      await this.#prisma.listMember.updateMany({
        where: {
          listId: listId,
        },
        data: {
          deletedAt: new Date(),
        },
      });

      return Result.ok(undefined);
    } catch (e) {
      return Result.err(this.parsePrismaError(e));
    }
  }

  async appendListMember(list: List): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.listMember.createMany({
        data: list.getMemberIds().map((memberId) => ({
          listId: list.getId(),
          memberId,
        })),
        skipDuplicates: true,
      });

      return Result.ok(undefined);
    } catch (e) {
      // NOTE: The list has been fetched, so a missing reference is the member.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2003'
      ) {
        return Result.err(
          new AccountNotFoundError('account not found', { cause: e }),
        );
      }
      return Result.err(this.parsePrismaError(e));
    }
  }

  async removeListMember(
    listID: ListID,
    accountID: AccountID,
  ): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.listMember.delete({
        where: {
          listId_memberId: {
            listId: listID,
            memberId: accountID,
          },
        },
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(this.parsePrismaError(e));
    }
  }
}

export const prismaListRepo = (client: PrismaClient) =>
  Ether.newEther(listRepoSymbol, () => new PrismaListRepository(client));

type DeserializeBookmarkArgs = Awaited<
  ReturnType<typeof prismaClient.bookmark.findMany>
>;

export class PrismaBookmarkTimelineRepository implements BookmarkTimelineRepository {
  readonly #TIMELINE_NOTE_LIMIT = 20;

  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  private deserialize(data: DeserializeBookmarkArgs): NoteID[] {
    return data.map((v) => v.noteId as NoteID);
  }

  async findByAccountID(
    id: AccountID,
    filter: BookmarkTimelineFilter,
  ): Promise<Result.Result<Error, NoteID[]>> {
    if (filter.afterId && filter.beforeId) {
      return Result.err(
        new TimelineCursorsConflictingError(
          'beforeID and afterID cannot be specified at the same time',
          { cause: null },
        ),
      );
    }

    const bookmarks = await this.#prisma.bookmark.findMany({
      where: {
        accountId: id,
        deletedAt: null,
      },
      orderBy: {
        createdAt: 'desc',
      },
      ...(filter.beforeId
        ? {
            cursor: {
              noteId_accountId: {
                noteId: filter.beforeId,
                accountId: id,
              },
            },
            // NOTE: Not include specified record
            skip: 1,
          }
        : {}),
      ...(filter.afterId
        ? {
            cursor: {
              noteId_accountId: {
                noteId: filter.afterId,
                accountId: id,
              },
            },
            skip: 1,
          }
        : {}),
      take: filter.afterId
        ? -this.#TIMELINE_NOTE_LIMIT
        : this.#TIMELINE_NOTE_LIMIT,
    });

    return Result.ok(this.deserialize(bookmarks));
  }
}

export const prismaBookmarkTimelineRepo = (client: PrismaClient) =>
  Ether.newEther(
    bookmarkTimelineRepoSymbol,
    () => new PrismaBookmarkTimelineRepository(client),
  );

type RawConversationDirectNote = Awaited<
  ReturnType<typeof prismaClient.directNote.findMany>
>[number];

export class PrismaConversationRepository implements ConversationRepository {
  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  private deserializeDirectNote(data: RawConversationDirectNote): DirectNote {
    return DirectNote.reconstruct({
      id: data.id as DirectNoteID,
      authorID: data.authorId as AccountID,
      recipientID: data.recipientId as AccountID,
      content: data.text,
      contentsWarningComment: data.contentsWarningComment,
      attachmentFileID: [],
      createdAt: data.createdAt,
      deletedAt: data.deletedAt ? Option.some(data.deletedAt) : Option.none(),
    });
  }

  async findByAccountID(
    _accountId: AccountID,
  ): Promise<Result.Result<Error, ConversationRecipient[]>> {
    // TODO: implement using DirectNote table
    return Result.ok([]);
  }

  async findConversationNotes(
    accountID: AccountID,
    recipientID: AccountID,
    filter: ConversationNotesFilter,
  ): Promise<Result.Result<Error, DirectNote[]>> {
    // For 'after' cursor (get notes newer than cursor): query asc then reverse to keep desc order.
    // For 'before' cursor or no cursor: query desc directly.
    const isAfter = filter.cursor?.type === 'after';
    try {
      const res = await this.#prisma.directNote.findMany({
        where: {
          deletedAt: null,
          OR: [
            { authorId: accountID, recipientId: recipientID },
            { authorId: recipientID, recipientId: accountID },
          ],
        },
        orderBy: { createdAt: isAfter ? 'asc' : 'desc' },
        take: filter.limit,
        ...(filter.cursor ? { cursor: { id: filter.cursor.id }, skip: 1 } : {}),
      });
      const notes = res.map((v) => this.deserializeDirectNote(v));
      return Result.ok(isAfter ? notes.reverse() : notes);
    } catch (e) {
      return Result.err(e as Error);
    }
  }
}

export const prismaConversationRepo = (client: PrismaClient) =>
  Ether.newEther(
    conversationRepoSymbol,
    () => new PrismaConversationRepository(client),
  );
