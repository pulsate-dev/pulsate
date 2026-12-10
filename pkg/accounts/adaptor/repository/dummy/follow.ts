import { Ether, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../../model/account.ts';
import type { AccountFollow } from '../../../model/follow.ts';
import {
  type AccountFollowCount,
  type AccountFollowRepository,
  followRepoSymbol,
} from '../../../model/repository.ts';

export class InMemoryAccountFollowRepository
  implements AccountFollowRepository
{
  readonly #data: Set<AccountFollow>;

  constructor(data?: AccountFollow[]) {
    this.#data = new Set(data);
  }

  async fetchAllFollowers(
    accountID: AccountID,
  ): Promise<Result.Result<Error, AccountFollow[]>> {
    const res = [...this.#data].filter((f) => f.getTargetID() === accountID);
    return Result.ok(res);
  }

  async fetchAllFollowing(
    accountID: AccountID,
  ): Promise<Result.Result<Error, AccountFollow[]>> {
    const res = [...this.#data].filter((f) => f.getFromID() === accountID);
    return Result.ok(res);
  }

  async follow(follow: AccountFollow): Promise<Result.Result<Error, void>> {
    this.#data.add(follow);
    return Result.ok(undefined);
  }

  async unfollow(follow: AccountFollow): Promise<Result.Result<Error, void>> {
    this.#data.delete(follow);
    return Result.ok(undefined);
  }

  async fetchOrderedFollowers(
    accountID: AccountID,
    limit: number,
  ): Promise<Result.Result<Error, AccountFollow[]>> {
    return Result.ok(
      [...this.#data]
        .filter((f) => f.getTargetID() === accountID)
        .sort((a, b) => {
          return a.getCreatedAt().getTime() - b.getCreatedAt().getTime();
        })
        .slice(0, limit),
    );
  }

  async fetchOrderedFollowing(
    accountID: AccountID,
    limit: number,
  ): Promise<Result.Result<Error, AccountFollow[]>> {
    return Result.ok(
      [...this.#data]
        .filter((f) => f.getFromID() === accountID)
        .sort((a, b) => {
          return a.getCreatedAt().getTime() - b.getCreatedAt().getTime();
        })
        .slice(0, limit),
    );
  }

  async followCount(
    accountID: AccountID,
  ): Promise<Result.Result<Error, AccountFollowCount>> {
    const count: AccountFollowCount = {
      followers: 0,
      following: 0,
    };

    for (const v of this.#data) {
      if (v.getTargetID() === accountID) {
        count.followers += 1;
      }
      if (v.getFromID() === accountID) {
        count.following += 1;
      }
    }

    return Result.ok(count);
  }

  async followCounts(
    accountIDs: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, AccountFollowCount>>> {
    const counts = new Map<AccountID, AccountFollowCount>(
      accountIDs.map((id) => [id, { followers: 0, following: 0 }]),
    );

    for (const v of this.#data) {
      const target = counts.get(v.getTargetID());
      if (target) {
        target.followers += 1;
      }
      const from = counts.get(v.getFromID());
      if (from) {
        from.following += 1;
      }
    }

    return Result.ok(counts);
  }
}

export const newFollowRepo = (data?: AccountFollow[]) =>
  Ether.newEther(
    followRepoSymbol,
    () => new InMemoryAccountFollowRepository(data),
  );
