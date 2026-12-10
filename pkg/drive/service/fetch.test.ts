import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it, vi } from 'vitest';

import type { Account } from '../../accounts/model/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { InMemoryMediaRepository } from '../adaptor/repository/dummy.ts';
import { DriveInsufficientPermissionError } from '../model/errors.ts';
import { generateDummyMedium } from '../testData/testData.ts';
import { FetchMediaService } from './fetch.ts';

describe('FetchMediaService', () => {
  const authorId = generateDummyID<Account>();
  const dummyMedium = generateDummyMedium({ authorId });
  const mediaRepository = new InMemoryMediaRepository([dummyMedium]);
  const service = new FetchMediaService(mediaRepository);

  it('should fetch media by author ID', async () => {
    const res = await service.fetchMediaByAuthorID(
      { kind: 'account', accountId: authorId },
      authorId,
    );

    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res)).toStrictEqual([dummyMedium]);
  });

  it('should not fetch media of another account', async () => {
    const findByAuthor = vi.spyOn(mediaRepository, 'findByAuthor');

    const res = await service.fetchMediaByAuthorID(
      {
        kind: 'account',
        accountId: generateDummyID<Account>(new Date('2024-01-02T00:00:00Z')),
      },
      authorId,
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      DriveInsufficientPermissionError,
    );
    expect(findByAuthor).not.toHaveBeenCalled();
  });
});
