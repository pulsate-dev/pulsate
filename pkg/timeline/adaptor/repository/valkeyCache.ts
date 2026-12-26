import { Ether, Result } from '@mikuroxina/mini-fn';
import type { Redis } from 'ioredis';
import type { AccountID } from '../../../accounts/model/account.ts';
import type { Note, NoteID } from '../../../notes/model/note.ts';
import {
  TimelineCacheNotFoundError,
  TimelineInternalError,
} from '../../model/errors.ts';
import type { ListID } from '../../model/list.ts';
import {
  type CacheBuiltMarkerKey,
  type CacheObjectKey,
  type TimelineNotesCacheRepository,
  timelineNotesCacheRepoSymbol,
} from '../../model/repository.ts';

export class ValkeyTimelineCacheRepository implements TimelineNotesCacheRepository {
  readonly #redisClient: Redis;
  constructor(redisClient: Redis) {
    this.#redisClient = redisClient;
  }

  private generateObjectKey(
    id: AccountID | ListID,
    timelineType: 'home' | 'list',
  ): CacheObjectKey {
    return `timeline:${timelineType}:${id}`;
  }

  async addNotesToHomeTimeline(
    accountID: AccountID,
    notes: Note[],
  ): Promise<Result.Result<Error, void>> {
    try {
      // ToDo: replace with bulk insert
      await Promise.all(
        notes.map((v) =>
          this.#redisClient.zadd(
            this.generateObjectKey(accountID, 'home'),
            v.getCreatedAt().getTime(),
            v.getID(),
          ),
        ),
      );
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(
        new TimelineInternalError('unknown valkey error', { cause: e }),
      );
    }
  }

  async addNotesToList(
    listID: ListID,
    notes: readonly Note[],
  ): Promise<Result.Result<Error, void>> {
    try {
      await Promise.all(
        notes.map((v) =>
          this.#redisClient.zadd(
            this.generateObjectKey(listID, 'list'),
            v.getCreatedAt().getTime(),
            v.getID(),
          ),
        ),
      );
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(
        new TimelineInternalError('unknown valkey error', { cause: e }),
      );
    }
  }

  async isHomeTimelineBuilt(
    accountID: AccountID,
  ): Promise<Result.Result<Error, boolean>> {
    return this.#isBuilt(this.generateObjectKey(accountID, 'home'));
  }

  async isListTimelineBuilt(
    listID: ListID,
  ): Promise<Result.Result<Error, boolean>> {
    return this.#isBuilt(this.generateObjectKey(listID, 'list'));
  }

  async #isBuilt(
    objectKey: CacheObjectKey,
  ): Promise<Result.Result<Error, boolean>> {
    try {
      const marker: CacheBuiltMarkerKey = `${objectKey}:built`;
      return Result.ok((await this.#redisClient.exists(marker)) === 1);
    } catch (e) {
      return Result.err(
        new TimelineInternalError('unknown valkey error', { cause: e }),
      );
    }
  }

  async replaceHomeTimeline(
    accountID: AccountID,
    notes: readonly Note[],
  ): Promise<Result.Result<Error, void>> {
    return this.#replace(this.generateObjectKey(accountID, 'home'), notes);
  }

  async replaceListTimeline(
    listID: ListID,
    notes: readonly Note[],
  ): Promise<Result.Result<Error, void>> {
    return this.#replace(this.generateObjectKey(listID, 'list'), notes);
  }

  // NOTE: A transaction keeps readers from seeing the timeline while it is empty.
  async #replace(
    objectKey: CacheObjectKey,
    notes: readonly Note[],
  ): Promise<Result.Result<Error, void>> {
    try {
      const marker: CacheBuiltMarkerKey = `${objectKey}:built`;
      const transaction = this.#redisClient
        .multi()
        .del(objectKey)
        .set(marker, 'true');
      // NOTE: ZADD requires at least one member.
      if (notes.length > 0) {
        transaction.zadd(
          objectKey,
          ...notes.flatMap((v) => [v.getCreatedAt().getTime(), v.getID()]),
        );
      }
      const results = await transaction.exec();
      const failure = results?.find(([error]) => error);
      if (!results || failure) {
        return Result.err(
          new TimelineInternalError('failed to replace timeline cache', {
            cause: failure?.[0] ?? null,
          }),
        );
      }
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(
        new TimelineInternalError('unknown valkey error', { cause: e }),
      );
    }
  }

  async getHomeTimeline(
    accountID: AccountID,
  ): Promise<Result.Result<Error, NoteID[]>> {
    try {
      const objectKey = this.generateObjectKey(accountID, 'home');
      const isKeyExists = await this.#redisClient.exists(objectKey);
      if (!isKeyExists) {
        return Result.err(
          new TimelineCacheNotFoundError('timeline cache not found', {
            cause: {
              timelineType: 'home',
              id: accountID,
            },
          }),
        );
      }

      const fetched = await this.#redisClient.zrange(objectKey, 0, -1, 'REV');
      return Result.ok(fetched as NoteID[]);
    } catch (e) {
      return Result.err(
        new TimelineInternalError('unknown valkey error', { cause: e }),
      );
    }
  }

  async getListTimeline(
    listID: ListID,
  ): Promise<Result.Result<Error, NoteID[]>> {
    try {
      const objectKey = this.generateObjectKey(listID, 'list');
      const isKeyExists = await this.#redisClient.exists(objectKey);
      if (!isKeyExists) {
        return Result.err(
          new TimelineCacheNotFoundError('timeline cache not found', {
            cause: {
              timelineType: 'list',
              id: listID,
            },
          }),
        );
      }

      const fetched = await this.#redisClient.zrange(objectKey, 0, -1, 'REV');
      return Result.ok(fetched as NoteID[]);
    } catch (e) {
      return Result.err(
        new TimelineInternalError('unknown valkey error', { cause: e }),
      );
    }
  }

  async deleteNotesFromHomeTimeline(
    accountID: AccountID,
    noteIDs: NoteID[],
  ): Promise<Result.Result<Error, void>> {
    try {
      await this.#redisClient.zrem(
        this.generateObjectKey(accountID, 'home'),
        ...noteIDs,
      );
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(
        new TimelineInternalError('unknown valkey error', { cause: e }),
      );
    }
  }

  async deleteNotesFromListTimeline(
    listID: ListID,
    noteIDs: NoteID[],
  ): Promise<Result.Result<Error, void>> {
    try {
      await this.#redisClient.zrem(
        this.generateObjectKey(listID, 'list'),
        ...noteIDs,
      );
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(
        new TimelineInternalError('unknown valkey error', { cause: e }),
      );
    }
  }
}
export const valkeyTimelineCacheRepo = (redisClient: Redis) =>
  Ether.newEther(
    timelineNotesCacheRepoSymbol,
    () => new ValkeyTimelineCacheRepository(redisClient),
  );
