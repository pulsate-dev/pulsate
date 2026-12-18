import { Option, Result } from '@mikuroxina/mini-fn';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InMemoryAccountRepository } from '../../accounts/adaptor/repository/dummy/account.ts';
import type { Account, AccountID } from '../../accounts/model/account.ts';
import { AccountNotFoundError } from '../../accounts/model/errors.ts';
import { generateDummyAccount } from '../../accounts/testData/testData.ts';
import { dummyMedium, dummyNSFWMedium } from '../../drive/testData/testData.ts';
import { dummyAccountModuleFacade } from '../../intermodule/testData/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import {
  InMemoryNoteAttachmentRepository,
  InMemoryNoteRepository,
  InMemoryReactionRepository,
} from '../adaptor/repository/dummy.ts';
import { NoteNotFoundError } from '../model/errors.ts';
import type { Note, NoteVisibility } from '../model/note.ts';
import { Reaction, type ReactionID } from '../model/reaction.ts';
import { NoteAction, NotePolicy } from '../policy/notePolicy.ts';
import { generateDummyNote, generateDummyNotes } from '../testData/testData.ts';
import { FetchService } from './fetch.ts';

const testAccount = generateDummyAccount({
  name: '@johndoe@example.com',
  deletedAt: new Date('2024-01-01T00:00:00Z'),
});
const frozenAccount = generateDummyAccount({
  name: '@frozen@example.com',
  frozen: 'frozen',
  deletedAt: new Date('2024-01-01T00:00:00Z'),
});
const testNote = generateDummyNote({
  authorID: testAccount.getID(),
  content: 'Hello world',
  attachmentFileID: [dummyMedium.getId(), dummyNSFWMedium.getId()],
});
const deletedNote = generateDummyNote({
  authorID: testAccount.getID(),
  content: 'Hello world',
  deletedAt: Option.some(new Date('2024-01-01T00:00:00Z')),
});
const frozenUserNote = generateDummyNote({
  authorID: frozenAccount.getID(),
  content: 'Hello world',
  deletedAt: Option.some(new Date('2024-01-01T00:00:00Z')),
});

const repository = new InMemoryNoteRepository([
  testNote,
  frozenUserNote,
  deletedNote,
]);
const accountRepository = new InMemoryAccountRepository([
  testAccount,
  frozenAccount,
]);
const noteAttachmentRepository = new InMemoryNoteAttachmentRepository(
  [dummyMedium, dummyNSFWMedium],
  [[testNote.getID(), [dummyMedium.getId(), dummyNSFWMedium.getId()]]],
);
const reactionRepository = new InMemoryReactionRepository();

const service = new FetchService(
  repository,
  dummyAccountModuleFacade,
  noteAttachmentRepository,
  reactionRepository,
);

describe('FetchService', () => {
  afterEach(() => accountRepository.reset());

  it('should fetch notes', async () => {
    vi.spyOn(dummyAccountModuleFacade, 'fetchAccount').mockImplementation(
      async () => {
        return Result.ok(testAccount);
      },
    );
    const res = await service.fetchNoteByID(testNote.getID());

    expect(Option.isSome(res)).toBe(true);
    expect(res[1]).toStrictEqual(testNote);
  });

  it('note not found', async () => {
    const res = await service.fetchNoteByID(generateDummyID<Note>());

    expect(Option.isNone(res)).toBe(true);
  });

  it('note deleted', async () => {
    const res = await service.fetchNoteByID(deletedNote.getID());

    expect(Option.isNone(res)).toBe(true);
  });

  it('fetchMany: should fetch notes', async () => {
    const testNotes = generateDummyNotes(5, (i) => ({
      authorID: testAccount.getID(),
      content: `Hello world ${i}`,
      attachmentFileID: [dummyMedium.getId(), dummyNSFWMedium.getId()],
    }));
    await Promise.all(testNotes.map((v) => repository.create(v)));
    const res = await service.fetchNotesByID(testNotes.map((v) => v.getID()));
    expect(Result.isOk(res)).toBe(true);

    const fetchedIDs = Result.unwrap(res)
      .map((v) => v.getID())
      .sort();
    expect(fetchedIDs).toStrictEqual(testNotes.map((v) => v.getID()).sort());
  });

  it('account frozen', async () => {
    vi.spyOn(dummyAccountModuleFacade, 'fetchAccount').mockImplementation(
      async () => {
        return Result.ok(frozenAccount);
      },
    );
    const res = await service.fetchNoteByID(frozenUserNote.getID());

    expect(Option.isNone(res)).toBe(true);
  });

  it('should fetch note attachments', async () => {
    const res = await service.fetchNoteAttachments(testNote.getID());
    expect(Result.isOk(res)).toBe(true);

    expect(Result.unwrap(res)).toStrictEqual([dummyMedium, dummyNSFWMedium]);
    expect(Result.unwrap(res)).toHaveLength(2);
  });

  it('should fetch attachments of multiple notes', async () => {
    const res = await service.fetchNoteAttachmentsByNoteIDs([
      testNote.getID(),
      deletedNote.getID(),
    ]);

    expect(Result.unwrap(res)).toStrictEqual(
      new Map([
        [testNote.getID(), [dummyMedium, dummyNSFWMedium]],
        [deletedNote.getID(), []],
      ]),
    );
  });

  it('should fetch reactions of multiple notes', async () => {
    const reaction = Reaction.reconstruct({
      id: generateDummyID<Reaction>() as ReactionID,
      accountID: testAccount.getID(),
      noteID: testNote.getID(),
      body: '🎉',
    });
    await reactionRepository.create(reaction);

    const res = await service.fetchNoteReactionsByNoteIDs([
      testNote.getID(),
      deletedNote.getID(),
    ]);

    expect(Result.unwrap(res)).toStrictEqual(
      new Map([
        [testNote.getID(), [reaction]],
        [deletedNote.getID(), []],
      ]),
    );
  });
});
const author = generateDummyAccount({
  createdAt: new Date('2024-01-01T00:00:00Z'),
});
const frozenAuthor = generateDummyAccount({
  createdAt: new Date('2024-01-02T00:00:00Z'),
  frozen: 'frozen',
});
const viewer = generateDummyAccount({
  createdAt: new Date('2024-01-03T00:00:00Z'),
});

const anonymous: Principal<AccountID> = { kind: 'anonymous' };
const viewerPrincipal: Principal<AccountID> = {
  kind: 'account',
  accountId: viewer.getID(),
};
const authorPrincipal: Principal<AccountID> = {
  kind: 'account',
  accountId: author.getID(),
};

const noteOf = (
  visibility: NoteVisibility,
  createdAt: Date,
  authorID = author.getID(),
): Note => generateDummyNote({ authorID, visibility, createdAt });

const publicNote = noteOf('PUBLIC', new Date('2024-02-01T00:00:00Z'));
const followersNote = noteOf('FOLLOWERS', new Date('2024-02-02T00:00:00Z'));
const directNote = noteOf('DIRECT', new Date('2024-02-03T00:00:00Z'));
const frozenAuthorNote = noteOf(
  'PUBLIC',
  new Date('2024-02-04T00:00:00Z'),
  frozenAuthor.getID(),
);
const renoteByViewer = generateDummyNote({
  authorID: viewer.getID(),
  createdAt: new Date('2024-02-05T00:00:00Z'),
  originalNoteID: Option.some(publicNote.getID()),
});
const reaction = Reaction.reconstruct({
  id: generateDummyID<Reaction>() as ReactionID,
  accountID: viewer.getID(),
  noteID: publicNote.getID(),
  body: '🎉',
});

describe('FetchService scoped fetches', () => {
  let scopedNoteRepository: InMemoryNoteRepository;
  let scopedAttachmentRepository: InMemoryNoteAttachmentRepository;
  let scopedReactionRepository: InMemoryReactionRepository;
  let scopedService: FetchService;

  beforeEach(() => {
    scopedNoteRepository = new InMemoryNoteRepository([
      publicNote,
      followersNote,
      directNote,
      frozenAuthorNote,
      renoteByViewer,
    ]);
    scopedAttachmentRepository = new InMemoryNoteAttachmentRepository(
      [dummyMedium],
      [[publicNote.getID(), [dummyMedium.getId()]]],
    );
    scopedReactionRepository = new InMemoryReactionRepository([reaction]);
    scopedService = new FetchService(
      scopedNoteRepository,
      dummyAccountModuleFacade,
      scopedAttachmentRepository,
      scopedReactionRepository,
    );

    const accounts = [author, frozenAuthor, viewer];
    vi.spyOn(dummyAccountModuleFacade, 'fetchAccount').mockImplementation(
      async (id) => {
        const account = accounts.find((v) => v.getID() === id);
        return account
          ? Result.ok(account)
          : Result.err(new AccountNotFoundError('not found', { cause: null }));
      },
    );
    vi.spyOn(dummyAccountModuleFacade, 'isFollowing').mockResolvedValue(
      Result.ok(false),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const scopeOf = (note: Note, principal: Principal<AccountID>) =>
    Result.unwrap(
      NotePolicy.authorize(principal, NoteAction.read, note, {
        isAuthorFrozen: false,
        isFollowingAuthor: false,
      }),
    );

  describe('authorizeNoteRead', () => {
    it('returns a scope bound to the note and principal when allowed', async () => {
      const res = await scopedService.authorizeNoteRead(
        publicNote.getID(),
        viewerPrincipal,
      );

      const scope = Result.unwrap(res);
      expect(scope.getNoteID()).toBe(publicNote.getID());
      expect(scope.getPrincipal()).toStrictEqual(viewerPrincipal);
    });

    it.each([
      ['a missing note', () => generateDummyID<Note>(), viewerPrincipal],
      [
        'a DIRECT note read by its author',
        () => directNote.getID(),
        authorPrincipal,
      ],
      [
        'a note of a frozen author',
        () => frozenAuthorNote.getID(),
        viewerPrincipal,
      ],
      [
        'a FOLLOWERS note read anonymously',
        () => followersNote.getID(),
        anonymous,
      ],
    ])('returns NoteNotFoundError for %s', async (_, noteID, principal) => {
      const res = await scopedService.authorizeNoteRead(noteID(), principal);

      expect(Result.unwrapErr(res)).toBeInstanceOf(NoteNotFoundError);
    });

    it('returns NoteNotFoundError when the author no longer exists', async () => {
      const orphanNote = noteOf(
        'PUBLIC',
        new Date('2024-02-06T00:00:00Z'),
        generateDummyID<Account>(new Date('2024-01-09T00:00:00Z')),
      );
      await scopedNoteRepository.create(orphanNote);

      const res = await scopedService.authorizeNoteRead(
        orphanNote.getID(),
        viewerPrincipal,
      );

      expect(Result.unwrapErr(res)).toBeInstanceOf(NoteNotFoundError);
    });

    it('does not convert failures to fetch the author into NoteNotFoundError', async () => {
      const failure = new Error('connection lost');
      vi.spyOn(dummyAccountModuleFacade, 'fetchAccount').mockResolvedValue(
        Result.err(failure),
      );

      const res = await scopedService.authorizeNoteRead(
        publicNote.getID(),
        viewerPrincipal,
      );

      expect(Result.unwrapErr(res)).toBe(failure);
    });

    it('allows a follower to read a FOLLOWERS note, checking the follow from the viewer to the author', async () => {
      const isFollowing = vi
        .spyOn(dummyAccountModuleFacade, 'isFollowing')
        .mockResolvedValue(Result.ok(true));

      const res = await scopedService.authorizeNoteRead(
        followersNote.getID(),
        viewerPrincipal,
      );

      expect(Result.isOk(res)).toBe(true);
      expect(isFollowing).toHaveBeenCalledWith(viewer.getID(), author.getID());
    });

    it('denies a non-follower to read a FOLLOWERS note', async () => {
      const res = await scopedService.authorizeNoteRead(
        followersNote.getID(),
        viewerPrincipal,
      );

      expect(Result.unwrapErr(res)).toBeInstanceOf(NoteNotFoundError);
    });

    it.each([
      [
        'the author reads a FOLLOWERS note',
        () => followersNote,
        authorPrincipal,
      ],
      ['an account reads a PUBLIC note', () => publicNote, viewerPrincipal],
      [
        'an anonymous user reads a FOLLOWERS note',
        () => followersNote,
        anonymous,
      ],
    ])('does not check follows when %s', async (_, note, principal) => {
      const isFollowing = vi.spyOn(dummyAccountModuleFacade, 'isFollowing');

      await scopedService.authorizeNoteRead(note().getID(), principal);

      expect(isFollowing).not.toHaveBeenCalled();
    });
  });

  describe('scopedFetchNote', () => {
    it('returns the scoped note', async () => {
      const res = await scopedService.scopedFetchNote(
        scopeOf(publicNote, viewerPrincipal),
      );

      expect(Result.unwrap(res)).toStrictEqual(publicNote);
    });

    it('returns NoteNotFoundError when the note is deleted after the scope was created', async () => {
      const scope = scopeOf(publicNote, viewerPrincipal);
      await scopedNoteRepository.deleteByID(publicNote.getID());

      const res = await scopedService.scopedFetchNote(scope);

      expect(Result.unwrapErr(res)).toBeInstanceOf(NoteNotFoundError);
    });
  });

  describe('scopedFetchNoteAttachments', () => {
    it('returns the attachments of the scoped note', async () => {
      const res = await scopedService.scopedFetchNoteAttachments(
        scopeOf(publicNote, viewerPrincipal),
      );

      expect(Result.unwrap(res)).toStrictEqual([dummyMedium]);
    });
  });

  describe('scopedFetchNoteReactions', () => {
    it('returns the reactions of the scoped note', async () => {
      const res = await scopedService.scopedFetchNoteReactions(
        scopeOf(publicNote, viewerPrincipal),
      );

      expect(Result.unwrap(res)).toStrictEqual([reaction]);
    });
  });

  describe('scopedFetchRenoteStatus', () => {
    it.each([
      ['true for the viewer who renoted it', viewerPrincipal, true],
      ['false for an account that did not renote it', authorPrincipal, false],
      ['false for anonymous users', anonymous, false],
    ])('returns %s', async (_, principal, expected) => {
      const res = await scopedService.scopedFetchRenoteStatus(
        scopeOf(publicNote, principal),
      );

      expect(Result.unwrap(res)).toBe(expected);
    });
  });
});
