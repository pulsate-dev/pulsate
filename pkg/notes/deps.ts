import { Cat, Ether } from '@mikuroxina/mini-fn';
import { prismaClient } from '../adaptors/prisma.ts';
import {
  accountModule,
  accountModuleEther,
  accountModuleFacadeSymbol,
} from '../intermodule/account.ts';
import { mediaModuleFacadeEther } from '../intermodule/media.ts';
import { eventPublisherEther } from '../internal/event/mod.ts';
import { clockSymbol, snowflakeIDGenerator } from '../internal/id/mod.ts';
import { BookmarkController } from './adaptor/controller/bookmark.ts';
import { NoteController } from './adaptor/controller/note.ts';
import { ReactionController } from './adaptor/controller/reaction.ts';
import { prismaDirectNoteRepo } from './adaptor/repository/prisma/directNote.ts';
import {
  prismaBookmarkRepo,
  prismaNoteAttachmentRepo,
  prismaNoteRepo,
  prismaReactionRepo,
} from './adaptor/repository/prisma/note.ts';
import { createService } from './service/create.ts';
import { createBookmark } from './service/createBookmark.ts';
import { createReactionService } from './service/createReaction.ts';
import { deleteBookmarkService } from './service/deleteBookmark.ts';
import { deleteReaction } from './service/deleteReaction.ts';
import { fetch, fetchSymbol } from './service/fetch.ts';
import { renote } from './service/renote.ts';
import {
  verifyAttachmentOwnership,
  verifyAttachmentOwnershipSymbol,
} from './service/verifyAttachmentOwnership.ts';

// These dependency Ethers are shared with the intermodule layer so both use the same instances.
export const directNoteRepoEther = prismaDirectNoteRepo(prismaClient);
export const noteAttachmentRepoEther = prismaNoteAttachmentRepo(prismaClient);
export const noteReactionRepoEther = prismaReactionRepo(prismaClient);
export const noteRepoEther = prismaNoteRepo(prismaClient);

const accountModuleFacade = Ether.newEther(
  accountModuleFacadeSymbol,
  () => accountModule,
);

class Clock {
  now() {
    return BigInt(Date.now());
  }
}

export const noteClockEther = Ether.newEther(clockSymbol, () => new Clock());
export const noteIdGeneratorEther = Ether.compose(noteClockEther)(
  snowflakeIDGenerator(0),
);

const verifyAttachmentOwnershipServiceInstance = Ether.runEther(
  Cat.cat(verifyAttachmentOwnership).feed(Ether.compose(mediaModuleFacadeEther))
    .value,
);
const verifyAttachmentOwnershipEther = Ether.newEther(
  verifyAttachmentOwnershipSymbol,
  () => verifyAttachmentOwnershipServiceInstance,
);

/** Shared service instances used by the intermodule layer and Notes module. */
export const noteFetchServiceInstance = Ether.runEther(
  Cat.cat(fetch)
    .feed(Ether.compose(noteRepoEther))
    .feed(Ether.compose(accountModuleFacade))
    .feed(Ether.compose(noteAttachmentRepoEther))
    .feed(Ether.compose(noteReactionRepoEther)).value,
);

const noteFetchServiceEther = Ether.newEther(
  fetchSymbol,
  () => noteFetchServiceInstance,
);

export const noteCreateServiceInstance = Ether.runEther(
  Cat.cat(createService)
    .feed(Ether.compose(noteRepoEther))
    .feed(Ether.compose(noteClockEther))
    .feed(Ether.compose(noteIdGeneratorEther))
    .feed(Ether.compose(noteAttachmentRepoEther))
    .feed(Ether.compose(accountModuleFacade))
    .feed(Ether.compose(verifyAttachmentOwnershipEther))
    .feed(Ether.compose(eventPublisherEther)).value,
);

const bookmarkRepository = prismaBookmarkRepo(prismaClient);

export const noteRenoteServiceInstance = Ether.runEther(
  Cat.cat(renote)
    .feed(Ether.compose(noteClockEther))
    .feed(Ether.compose(noteRepoEther))
    .feed(Ether.compose(noteIdGeneratorEther))
    .feed(Ether.compose(noteAttachmentRepoEther))
    .feed(Ether.compose(accountModuleEther))
    .feed(Ether.compose(verifyAttachmentOwnershipEther))
    .feed(Ether.compose(eventPublisherEther)).value,
);

export const noteController = new NoteController(
  noteCreateServiceInstance,
  noteFetchServiceInstance,
  noteRenoteServiceInstance,
  accountModule,
);

const createBookmarkServiceObj = Ether.runEther(
  Cat.cat(createBookmark)
    .feed(Ether.compose(noteRepoEther))
    .feed(Ether.compose(bookmarkRepository))
    .feed(Ether.compose(eventPublisherEther))
    .feed(Ether.compose(noteFetchServiceEther)).value,
);

const deleteBookmarkServiceObj = Ether.runEther(
  Cat.cat(deleteBookmarkService)
    .feed(Ether.compose(noteRepoEther))
    .feed(Ether.compose(bookmarkRepository))
    .feed(Ether.compose(eventPublisherEther)).value,
);

export const bookmarkController = new BookmarkController(
  createBookmarkServiceObj,
  deleteBookmarkServiceObj,
  noteFetchServiceInstance,
);

const createReactionServiceObj = Ether.runEther(
  Cat.cat(createReactionService)
    .feed(Ether.compose(noteIdGeneratorEther))
    .feed(Ether.compose(noteReactionRepoEther))
    .feed(Ether.compose(noteRepoEther))
    .feed(Ether.compose(eventPublisherEther))
    .feed(Ether.compose(noteFetchServiceEther)).value,
);

const deleteReactionServiceObj = Ether.runEther(
  Cat.cat(deleteReaction)
    .feed(Ether.compose(noteReactionRepoEther))
    .feed(Ether.compose(noteRepoEther))
    .feed(Ether.compose(eventPublisherEther)).value,
);

export const reactionController = new ReactionController(
  createReactionServiceObj,
  noteFetchServiceInstance,
  deleteReactionServiceObj,
);
