import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../../../accounts/model/account.ts';
import {
  Prisma,
  type PrismaClient,
} from '../../../../adaptors/prisma/client.ts';
import type { prismaClient } from '../../../../adaptors/prisma.ts';
import { Medium, type MediumID } from '../../../../drive/model/medium.ts';
import { Bookmark } from '../../../model/bookmark.ts';
import {
  NoteAlreadyReactedError,
  NoteNotFoundError,
} from '../../../model/errors.ts';
import { Note, type NoteID, type NoteVisibility } from '../../../model/note.ts';
import { Reaction, type ReactionID } from '../../../model/reaction.ts';
import { RenoteStatus } from '../../../model/renoteStatus.ts';
import {
  type BookmarkRepository,
  bookmarkRepoSymbol,
  type NoteAttachmentRepository,
  type NoteRepository,
  noteAttachmentRepoSymbol,
  noteRepoSymbol,
  type ReactionRepository,
  reactionRepoSymbol,
} from '../../../model/repository.ts';
import type { NoteReadScope } from '../../../policy/notePolicy.ts';
import { noteModuleLogger } from '../../logger.ts';

type DeserializeNoteArgs = Prisma.NoteGetPayload<{
  include: { noteAttachment: true };
}>;

// NOTE: Must match the DIRECT value used in PrismaNoteRepository#serialize.
const DIRECT_VISIBILITY = 3;

/**
 * Re-applies the Notes-owned read conditions of the parent note when fetching related data.
 * Author state and follow relationships belong to the Accounts module and are checked only by NotePolicy.
 */
const readableNoteWhere = (scope: NoteReadScope): Prisma.NoteWhereInput => ({
  id: scope.getNoteID(),
  deletedAt: null,
  visibility: { not: DIRECT_VISIBILITY },
});

const readableNoteNotFound = (scope: NoteReadScope): NoteNotFoundError =>
  new NoteNotFoundError('Note not found', {
    cause: { noteID: scope.getNoteID() },
  });

export class PrismaNoteRepository implements NoteRepository {
  readonly #client: PrismaClient;
  constructor(client: PrismaClient) {
    this.#client = client;
  }

  private serialize(note: Note): Prisma.NoteCreateInput {
    const visibility = () => {
      switch (note.getVisibility()) {
        case 'PUBLIC':
          return 0;
        case 'HOME':
          return 1;
        case 'FOLLOWERS':
          return 2;
        case 'DIRECT':
          return 3;
      }
    };

    return {
      id: note.getID(),
      text: note.getContent(),
      contentsWarningComment: note.getCwComment(),
      visibility: visibility(),
      author: {
        connect: {
          id: note.getAuthorID(),
        },
      },
      renote: Option.isSome(note.getOriginalNoteID())
        ? {
            connect: {
              id: Option.unwrap(note.getOriginalNoteID()),
            },
          }
        : undefined,
      createdAt: note.getCreatedAt(),
      deletedAt: Option.isNone(note.getDeletedAt())
        ? undefined
        : Option.unwrap(note.getDeletedAt()),
    };
  }

  private deserialize(data: DeserializeNoteArgs): Note {
    if (!data) {
      throw new Error('Invalid Note data');
    }
    const visibility = (): NoteVisibility => {
      switch (data.visibility) {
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
      id: data.id as NoteID,
      content: data.text,
      authorID: data.authorId as AccountID,
      createdAt: data.createdAt,
      deletedAt: !data.deletedAt ? Option.none() : Option.some(data.deletedAt),
      contentsWarningComment: data.contentsWarningComment,
      originalNoteID: data.renoteId
        ? Option.some(data.renoteId as NoteID)
        : Option.none(),
      attachmentFileID: data.noteAttachment.map(
        (attachment) => attachment.mediumId as MediumID,
      ),
      // ToDo: add SendTo field to schema
      sendTo: Option.none(),
      updatedAt: Option.none(),
      visibility: visibility() as NoteVisibility,
    });
  }

  async create(note: Note): Promise<Result.Result<Error, void>> {
    const serialized = this.serialize(note);
    try {
      await this.#client.note.create({
        data: serialized,
      });
    } catch (e) {
      return Result.err(e as Error);
    }
    return Result.ok(undefined);
  }

  async deleteByID(id: NoteID): Promise<Result.Result<Error, void>> {
    try {
      // NOTE: logical delete
      await this.#client.note.update({
        where: {
          id,
        },
        data: {
          // ToDo: use Note.deletedAt
          deletedAt: new Date(),
        },
      });
    } catch (e) {
      return Result.err(e as Error);
    }
    return Result.ok(undefined);
  }

  async findByAuthorID(
    authorId: AccountID,
    limit: number,
  ): Promise<Option.Option<Note[]>> {
    try {
      const res = await this.#client.note.findMany({
        where: {
          authorId,
          deletedAt: null,
        },
        take: limit,
        include: { noteAttachment: { where: { deletedAt: null } } },
        orderBy: {
          createdAt: 'desc',
        },
      });
      return Option.some(res.map((v) => this.deserialize(v)));
    } catch {
      // ToDo: logging here
      return Option.none();
    }
  }

  async findManyByIDs(ids: NoteID[]): Promise<Result.Result<Error, Note[]>> {
    try {
      const res = await this.#client.note.findMany({
        where: {
          id: {
            in: [...new Set(ids)],
          },
          deletedAt: null,
        },
        include: { noteAttachment: { where: { deletedAt: null } } },
        orderBy: {
          createdAt: 'desc',
        },
      });
      return Result.ok(res.map((v) => this.deserialize(v)));
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async findByID(id: NoteID): Promise<Option.Option<Note>> {
    try {
      const res = await this.#client.note.findUniqueOrThrow({
        where: {
          id,
          deletedAt: null,
        },
        include: { noteAttachment: { where: { deletedAt: null } } },
      });
      return Option.some(this.deserialize(res));
    } catch {
      return Option.none();
    }
  }

  async scopedFindByID(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Note>> {
    try {
      const res = await this.#client.note.findFirst({
        where: readableNoteWhere(scope),
        include: { noteAttachment: { where: { deletedAt: null } } },
      });
      if (!res) {
        return Result.err(readableNoteNotFound(scope));
      }
      return Result.ok(this.deserialize(res));
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async fetchRenoteStatus(
    accountId: AccountID,
    noteIDs: readonly NoteID[],
  ): Promise<RenoteStatus[]> {
    try {
      const renotes = await this.#client.note.findMany({
        where: {
          authorId: accountId,
          renoteId: {
            in: noteIDs as NoteID[],
          },
          deletedAt: null,
        },
        select: {
          renoteId: true,
        },
      });

      const renotedSet = new Set(
        renotes
          .map((r) => r.renoteId)
          .filter((id): id is string => id !== null),
      );

      return noteIDs.map((noteID) =>
        RenoteStatus.new(accountId, noteID, renotedSet.has(noteID)),
      );
    } catch {
      noteModuleLogger.warn('Failed to fetch renote status:', {
        accountID: accountId,
        noteIDs,
      });
      // NOTE: If query fails, return all false
      return noteIDs.map((noteID) =>
        RenoteStatus.new(accountId, noteID, false),
      );
    }
  }

  async scopedFetchRenoteStatus(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, boolean>> {
    const principal = scope.getPrincipal();
    if (principal.kind === 'anonymous') {
      return Result.ok(false);
    }

    try {
      const count = await this.#client.note.count({
        where: {
          authorId: principal.accountId,
          renoteId: scope.getNoteID(),
          deletedAt: null,
        },
      });
      return Result.ok(count > 0);
    } catch (e) {
      return Result.err(e as Error);
    }
  }
}
export const prismaNoteRepo = (client: PrismaClient) =>
  Ether.newEther(noteRepoSymbol, () => new PrismaNoteRepository(client));

export class PrismaBookmarkRepository implements BookmarkRepository {
  readonly #client: PrismaClient;
  constructor(client: PrismaClient) {
    this.#client = client;
  }

  async create(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Result.Result<Error, void>> {
    try {
      // NOTE: A removed bookmark remains as a soft deleted row, which has to be revived.
      await this.#client.bookmark.upsert({
        where: {
          noteId_accountId: {
            noteId: id.noteID,
            accountId: id.accountID,
          },
        },
        create: {
          noteId: id.noteID,
          accountId: id.accountID,
        },
        update: { deletedAt: null, createdAt: new Date() },
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async deleteByID(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Result.Result<Error, void>> {
    try {
      await this.#client.bookmark.update({
        where: {
          noteId_accountId: {
            accountId: id.accountID,
            noteId: id.noteID,
          },
        },
        data: {
          deletedAt: new Date(),
        },
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async findByAccountID(id: AccountID): Promise<Option.Option<Bookmark[]>> {
    try {
      const res = await this.#client.bookmark.findMany({
        where: {
          accountId: id,
          deletedAt: null,
        },
      });
      return Option.some(
        res.map((v) =>
          Bookmark.reconstruct({
            noteID: v.noteId as NoteID,
            accountID: v.accountId as AccountID,
          }),
        ),
      );
    } catch {
      return Option.none();
    }
  }

  async findByID(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Option.Option<Bookmark>> {
    try {
      const res = await this.#client.bookmark.findUniqueOrThrow({
        where: {
          noteId_accountId: {
            accountId: id.accountID,
            noteId: id.noteID,
          },
          deletedAt: null,
        },
      });
      return Option.some(
        Bookmark.reconstruct({
          noteID: res.noteId as NoteID,
          accountID: res.accountId as AccountID,
        }),
      );
    } catch {
      return Option.none();
    }
  }
}
export const prismaBookmarkRepo = (client: PrismaClient) =>
  Ether.newEther(
    bookmarkRepoSymbol,
    () => new PrismaBookmarkRepository(client),
  );

type DeserializeNoteAttachmentArgs = Awaited<
  ReturnType<
    typeof prismaClient.noteAttachment.findMany<{ include: { medium: true } }>
  >
>;

export class PrismaNoteAttachmentRepository
  implements NoteAttachmentRepository
{
  readonly #client: PrismaClient;
  constructor(client: PrismaClient) {
    this.#client = client;
  }

  private deserialize(data: DeserializeNoteAttachmentArgs): Medium[] {
    return data.map((v) => {
      const medium = v.medium;
      return Medium.reconstruct({
        authorId: medium.authorId as AccountID,
        hash: medium.hash,
        id: medium.id as MediumID,
        mime: medium.mime,
        name: medium.name,
        nsfw: medium.nsfw,
        thumbnailUrl: Option.fromPredicate((url: string) => url !== '')(
          medium.thumbnailUrl,
        ),
        url: Option.fromPredicate((url: string) => url !== '')(medium.url),
      });
    });
  }

  async create(
    noteID: NoteID,
    attachmentFileID: MediumID[],
  ): Promise<Result.Result<Error, void>> {
    const data = attachmentFileID.map((v) => {
      return {
        noteId: noteID,
        mediumId: v,
        alt: '',
      };
    });

    try {
      await this.#client.noteAttachment.createMany({
        data,
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async findByNoteID(noteID: NoteID): Promise<Result.Result<Error, Medium[]>> {
    try {
      const res = await this.#client.noteAttachment.findMany({
        where: {
          noteId: noteID,
          deletedAt: null,
        },
        include: {
          medium: true,
        },
      });
      return Result.ok(this.deserialize(res));
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async findByNoteIDs(
    noteIDs: readonly NoteID[],
  ): Promise<Result.Result<Error, Map<NoteID, Medium[]>>> {
    try {
      const res = await this.#client.noteAttachment.findMany({
        where: {
          noteId: { in: noteIDs as NoteID[] },
          deletedAt: null,
        },
        include: {
          medium: true,
        },
      });
      const attachments = Map.groupBy(res, (v) => v.noteId as NoteID);
      return Result.ok(
        new Map(
          noteIDs.map((id) => [
            id,
            this.deserialize(attachments.get(id) ?? []),
          ]),
        ),
      );
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async scopedFindByNoteID(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Medium[]>> {
    try {
      // NOTE: Fetching attachments through the parent note distinguishes an unreadable note from a note without attachments in a single query.
      const res = await this.#client.note.findFirst({
        where: readableNoteWhere(scope),
        select: {
          noteAttachment: {
            where: { deletedAt: null, medium: { deletedAt: null } },
            include: { medium: true },
          },
        },
      });
      if (!res) {
        return Result.err(readableNoteNotFound(scope));
      }
      return Result.ok(this.deserialize(res.noteAttachment));
    } catch (e) {
      return Result.err(e as Error);
    }
  }
}
export const prismaNoteAttachmentRepo = (client: PrismaClient) =>
  Ether.newEther(
    noteAttachmentRepoSymbol,
    () => new PrismaNoteAttachmentRepository(client),
  );

type DeserializeReactionArgs = Awaited<
  ReturnType<typeof prismaClient.reaction.findUnique>
>;
export class PrismaReactionRepository implements ReactionRepository {
  readonly #client: PrismaClient;
  constructor(client: PrismaClient) {
    this.#client = client;
  }

  private deserialize(data: DeserializeReactionArgs): Reaction {
    if (!data) {
      throw new Error('Invalid Reaction data');
    }

    return Reaction.reconstruct({
      id: data.reactionId as ReactionID,
      noteID: data.reactedToId as NoteID,
      accountID: data.reactedById as AccountID,
      body: data.body,
    });
  }

  async create(reaction: Reaction): Promise<Result.Result<Error, void>> {
    try {
      await this.#client.reaction.create({
        data: {
          reactionId: reaction.getID(),
          reactedToId: reaction.getNoteID(),
          reactedById: reaction.getAccountID(),
          body: reaction.getEmoji(),
        },
      });

      return Result.ok(undefined);
    } catch (e) {
      // NOTE: An account can react to a note only once, which the database enforces.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        return Result.err(
          new NoteAlreadyReactedError('already reacted', { cause: e }),
        );
      }
      return Result.err(e as Error);
    }
  }

  async findByID(id: ReactionID): Promise<Result.Result<Error, Reaction>> {
    try {
      const res = await this.#client.reaction.findUnique({
        where: {
          reactionId: id,
          deletedAt: null,
        },
      });

      return Result.ok(this.deserialize(res));
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async findByCompositeID(id: {
    noteID: NoteID;
    accountID: AccountID;
  }): Promise<Result.Result<Error, Reaction>> {
    try {
      const res = await this.#client.reaction.findUnique({
        where: {
          reactedById_reactedToId: {
            reactedById: id.accountID,
            reactedToId: id.noteID,
          },
          deletedAt: null,
        },
      });

      return Result.ok(this.deserialize(res));
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async reactionsByAccount(
    id: AccountID,
  ): Promise<Result.Result<Error, Reaction[]>> {
    try {
      const res = await this.#client.reaction.findMany({
        where: {
          reactedById: id,
          deletedAt: null,
        },
      });

      return Result.ok(res.map((v) => this.deserialize(v)));
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async findByNoteID(id: NoteID): Promise<Result.Result<Error, Reaction[]>> {
    try {
      const res = await this.#client.reaction.findMany({
        where: {
          reactedToId: id,
          deletedAt: null,
        },
      });

      return Result.ok(res.map((v) => this.deserialize(v)));
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async findByNoteIDs(
    noteIDs: readonly NoteID[],
  ): Promise<Result.Result<Error, Map<NoteID, Reaction[]>>> {
    try {
      const res = await this.#client.reaction.findMany({
        where: {
          reactedToId: { in: noteIDs as NoteID[] },
          deletedAt: null,
        },
      });
      const reactions = Map.groupBy(res, (v) => v.reactedToId as NoteID);
      return Result.ok(
        new Map(
          noteIDs.map((id) => [
            id,
            (reactions.get(id) ?? []).map((v) => this.deserialize(v)),
          ]),
        ),
      );
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async scopedFindByNoteID(
    scope: NoteReadScope,
  ): Promise<Result.Result<Error, Reaction[]>> {
    try {
      // NOTE: Fetching reactions through the parent note distinguishes an unreadable note from a note without reactions in a single query.
      const res = await this.#client.note.findFirst({
        where: readableNoteWhere(scope),
        select: { reaction: { where: { deletedAt: null } } },
      });
      if (!res) {
        return Result.err(readableNoteNotFound(scope));
      }
      return Result.ok(res.reaction.map((v) => this.deserialize(v)));
    } catch (e) {
      return Result.err(e as Error);
    }
  }

  async deleteByID(id: ReactionID): Promise<Result.Result<Error, void>> {
    try {
      await this.#client.reaction.delete({
        where: {
          reactionId: id,
        },
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(e as Error);
    }
  }
}
export const prismaReactionRepo = (client: PrismaClient) =>
  Ether.newEther(
    reactionRepoSymbol,
    () => new PrismaReactionRepository(client),
  );
