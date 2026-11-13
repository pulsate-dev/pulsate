import { readFile } from 'node:fs/promises';

import { Result } from '@mikuroxina/mini-fn';
import { afterEach, describe, expect, it, type MockedObject, vi } from 'vitest';

import type { Account } from '../../accounts/model/account.ts';
import type { EventPublisher } from '../../internal/event/mod.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { MockClock, SnowflakeIDGenerator } from '../../internal/id/mod.ts';
import { InMemoryMediaRepository } from '../adaptor/repository/dummy.ts';
import { LocalStorage } from '../adaptor/storage/dummy.ts';
import {
  DriveInsufficientPermissionError,
  MediaSizeTooLargeError,
  MediaTypeInvalidError,
} from '../model/errors.ts';
import { UploadMediaService } from './upload.ts';

describe('upload', () => {
  const authorId = generateDummyID<Account>();
  const principal = { kind: 'account', accountId: authorId } as const;
  const clock = new MockClock(new Date());
  const idGenerator = new SnowflakeIDGenerator(0, clock);
  const repository = new InMemoryMediaRepository([]);
  const storageService = new LocalStorage();
  const eventPublisher = {
    publishMany: vi.fn(async () => Result.ok(undefined)),
  } as const satisfies MockedObject<EventPublisher>;
  const service = new UploadMediaService(
    idGenerator,
    repository,
    storageService,
    1024 * 1024 * 10,
    eventPublisher,
  );

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('valid files', async () => {
    const a = await readFile('./pkg/drive/testData/flower.jpeg');
    const res = await service.handle({
      principal,
      name: 'flower.jpg',
      authorId: authorId,
      nsfw: false,
      file: a,
    });
    const unwrapped = Result.unwrap(res);
    expect(unwrapped.getHash()).toStrictEqual(
      'U6IX{S^gnNNH0Kxv?bM{IU%MWBxu~WRiRk%L',
    );
    expect(unwrapped.getAuthorId()).toStrictEqual(authorId);
    expect(unwrapped.getName()).toStrictEqual('flower.jpg');
    expect(unwrapped.isNsfw()).toStrictEqual(false);
  });

  it('publishes medium.created event', async () => {
    const a = await readFile('./pkg/drive/testData/flower.jpeg');
    const res = await service.handle({
      principal,
      name: 'flower.jpg',
      authorId: authorId,
      nsfw: false,
      file: a,
    });
    Result.unwrap(res);

    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'medium.created' }),
    ]);
  });

  it('does not write to storage for another account', async () => {
    const upload = vi.spyOn(storageService, 'upload');
    const a = await readFile('./pkg/drive/testData/flower.jpeg');

    const res = await service.handle({
      principal: { kind: 'anonymous' },
      name: 'flower.jpg',
      authorId: authorId,
      nsfw: false,
      file: a,
    });

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      DriveInsufficientPermissionError,
    );
    expect(upload).not.toHaveBeenCalled();
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
  });

  it('if file too large', async () => {
    const s = new UploadMediaService(
      idGenerator,
      repository,
      storageService,
      10,
      eventPublisher,
    );
    const a = await readFile('./pkg/drive/testData/flower.jpeg');
    const res = await s.handle({
      principal,
      name: 'flower.jpg',
      authorId: authorId,
      nsfw: false,
      file: a,
    });
    expect(Result.isErr(res)).toStrictEqual(true);
    expect(res[1]).toStrictEqual(
      new MediaSizeTooLargeError('File size is too large', { cause: null }),
    );
  });

  it('if unsupported file type', async () => {
    const a = await readFile('./pkg/drive/testData/tokyo.heic');
    const res = await service.handle({
      principal,
      name: 'tokyo.heic',
      authorId: authorId,
      nsfw: false,
      file: a,
    });
    expect(Result.isErr(res)).toStrictEqual(true);
    expect(res[1]).toStrictEqual(
      new MediaTypeInvalidError('Invalid file type', { cause: null }),
    );
  });
});
