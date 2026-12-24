import { Result } from '@mikuroxina/mini-fn';
import {
  beforeEach,
  describe,
  expect,
  it,
  type MockedObject,
  vi,
} from 'vitest';
import type { Account } from '../../accounts/model/account.ts';
import { generateDummyAccount } from '../../accounts/testData/testData.ts';
import type { Medium } from '../../drive/model/medium.ts';
import { generateDummyMedium } from '../../drive/testData/testData.ts';
import type { AccountModuleFacade } from '../../intermodule/account.ts';
import type { MediaModuleFacade } from '../../intermodule/media.ts';
import type { EventPublisher } from '../../internal/event/mod.ts';
import { generateDummyID, generateDummyIDs } from '../../internal/id/dummy.ts';
import { MockClock, SnowflakeIDGenerator } from '../../internal/id/mod.ts';
import {
  NoteAttachmentNotFoundError,
  NoteInsufficientPermissionError,
} from '../model/errors.ts';
import type {
  DirectNoteAttachmentRepository,
  DirectNoteRepository,
} from '../model/repository.ts';
import { CreateDirectNoteService } from './createDirect.ts';
import { VerifyAttachmentOwnershipService } from './verifyAttachmentOwnership.ts';

const author: Account = generateDummyAccount({
  name: '@author@example.com',
  role: 'normal',
  silenced: 'normal',
  status: 'active',
  frozen: 'normal',
  createdAt: new Date('2023-09-10T00:00:00Z'),
});

const recipient: Account = generateDummyAccount({
  name: '@recipient@example.com',
  role: 'normal',
  silenced: 'normal',
  status: 'active',
  frozen: 'normal',
  createdAt: new Date('2023-09-10T00:00:00Z'),
});

const mockDirectNoteRepo: DirectNoteRepository = {
  create: vi.fn().mockResolvedValue(Result.ok(undefined)),
  findByID: vi.fn(),
  findByRecipientID: vi.fn(),
  deleteByID: vi.fn(),
};

const mockDirectNoteAttachmentRepo: DirectNoteAttachmentRepository = {
  create: vi.fn().mockResolvedValue(Result.ok(undefined)),
  findByDirectNoteID: vi.fn(),
};

const mockAccountModule = {
  fetchAccount: vi.fn(),
} as unknown as AccountModuleFacade;
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;

const mediaModule = {
  fetchMedia: vi.fn(),
} as unknown as MediaModuleFacade;
const service = new CreateDirectNoteService({
  verifyAttachmentOwnershipService: new VerifyAttachmentOwnershipService(
    mediaModule,
  ),
  directNoteRepository: mockDirectNoteRepo,
  directNoteAttachmentRepository: mockDirectNoteAttachmentRepo,
  idGenerator: new SnowflakeIDGenerator(0, {
    now: () => BigInt(new Date('2023-10-10T00:00:00Z').getTime()),
  }),
  clock: new MockClock(new Date('2023-09-10T00:00:00Z')),
  accountModule: mockAccountModule,
  eventPublisher,
});

describe('CreateDirectNoteService', () => {
  beforeEach(() => {
    vi.mocked(mediaModule.fetchMedia).mockResolvedValue(
      Result.ok(generateDummyMedium({ authorId: author.getID() })),
    );
    vi.mocked(mockAccountModule.fetchAccount).mockResolvedValue(
      Result.ok(author),
    );
    vi.mocked(mockDirectNoteRepo.create).mockResolvedValue(
      Result.ok(undefined),
    );
    vi.mocked(mockDirectNoteAttachmentRepo.create).mockResolvedValue(
      Result.ok(undefined),
    );
  });

  it('should create a direct note', async () => {
    vi.mocked(mockAccountModule.fetchAccount)
      .mockResolvedValueOnce(Result.ok(author))
      .mockResolvedValueOnce(Result.ok(recipient));

    const res = await service.handle(
      'Hello',
      '',
      author.getID(),
      recipient.getID(),
      [],
    );

    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res).getContent()).toBe('Hello');
    expect(Result.unwrap(res).getAuthorID()).toBe(author.getID());
    expect(Result.unwrap(res).getRecipientID()).toBe(recipient.getID());
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'note.created' }),
    ]);
  });

  it('should return error when author not found', async () => {
    vi.mocked(mockAccountModule.fetchAccount).mockResolvedValueOnce(
      Result.err(new Error('not found')),
    );

    const res = await service.handle(
      'Hello',
      '',
      generateDummyID<Account>(),
      recipient.getID(),
      [],
    );

    expect(Result.isErr(res)).toBe(true);
    expect(Result.unwrapErr(res).message).toBe('Author not found');
  });

  it('should return error when recipient not found', async () => {
    vi.mocked(mockAccountModule.fetchAccount)
      .mockResolvedValueOnce(Result.ok(author))
      .mockResolvedValueOnce(Result.err(new Error('not found')));

    const res = await service.handle(
      'Hello',
      '',
      author.getID(),
      generateDummyID<Account>(),
      [],
    );

    expect(Result.isErr(res)).toBe(true);
    expect(Result.unwrapErr(res).message).toBe('Recipient not found');
  });

  it('should return error when content exceeds 3000 chars', async () => {
    vi.mocked(mockAccountModule.fetchAccount)
      .mockResolvedValueOnce(Result.ok(author))
      .mockResolvedValueOnce(Result.ok(recipient));

    const res = await service.handle(
      'a'.repeat(3001),
      '',
      author.getID(),
      recipient.getID(),
      [],
    );

    expect(Result.isErr(res)).toBe(true);
    expect(Result.unwrapErr(res).name).toBe('DirectNoteContentLengthError');
  });

  it('should return error when too many attachments (>16)', async () => {
    vi.mocked(mockAccountModule.fetchAccount)
      .mockResolvedValueOnce(Result.ok(author))
      .mockResolvedValueOnce(Result.ok(recipient));

    const res = await service.handle(
      'Hello',
      '',
      author.getID(),
      recipient.getID(),
      generateDummyIDs<Medium>(17),
    );

    expect(Result.isErr(res)).toBe(true);
    expect(Result.unwrapErr(res).name).toBe(
      'DirectNoteTooManyAttachmentsError',
    );
  });

  it('should return error when content, cw comment, and attachments are all empty', async () => {
    vi.mocked(mockAccountModule.fetchAccount)
      .mockResolvedValueOnce(Result.ok(author))
      .mockResolvedValueOnce(Result.ok(recipient));

    const res = await service.handle(
      '',
      '',
      author.getID(),
      recipient.getID(),
      [],
    );

    expect(Result.isErr(res)).toBe(true);
    expect(Result.unwrapErr(res).name).toBe('DirectNoteContentLengthError');
  });

  it('should not call attachment repo when attachmentFileID is empty', async () => {
    vi.mocked(mockAccountModule.fetchAccount)
      .mockResolvedValueOnce(Result.ok(author))
      .mockResolvedValueOnce(Result.ok(recipient));
    vi.mocked(mockDirectNoteAttachmentRepo.create).mockClear();

    await service.handle('Hello', '', author.getID(), recipient.getID(), []);

    expect(mockDirectNoteAttachmentRepo.create).not.toHaveBeenCalled();
  });

  it('cannot be sent by a frozen account', async () => {
    vi.mocked(mockAccountModule.fetchAccount).mockResolvedValueOnce(
      Result.ok(generateDummyAccount({ frozen: 'frozen' })),
    );

    const res = await service.handle(
      'Hello',
      '',
      author.getID(),
      recipient.getID(),
      [],
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      NoteInsufficientPermissionError,
    );
  });

  it('cannot attach a medium of another account', async () => {
    vi.mocked(mediaModule.fetchMedia).mockResolvedValue(
      Result.ok(generateDummyMedium({ authorId: recipient.getID() })),
    );

    const res = await service.handle(
      'Hello',
      '',
      author.getID(),
      recipient.getID(),
      [generateDummyID<Medium>()],
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(NoteAttachmentNotFoundError);
  });

  it('should call attachment repo when attachments are provided', async () => {
    vi.mocked(mockAccountModule.fetchAccount)
      .mockResolvedValueOnce(Result.ok(author))
      .mockResolvedValueOnce(Result.ok(recipient));

    const attachments = generateDummyIDs<Medium>(2);
    const res = await service.handle(
      'Hello',
      '',
      author.getID(),
      recipient.getID(),
      attachments,
    );

    expect(Result.isOk(res)).toBe(true);
    expect(mockDirectNoteAttachmentRepo.create).toHaveBeenCalled();
  });
});
