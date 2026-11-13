import { Ether, Option, Result } from '@mikuroxina/mini-fn';

import type { prismaClient } from '../../../../adaptors/prisma.ts';
import type { PrismaClient } from '../../../../adaptors/prisma/client.ts';
import { Medium, type MediumID } from '../../../../drive/model/medium.ts';
import type { AccountID } from '../../../model/account.ts';
import { AccountInternalError } from '../../../model/errors.ts';
import {
  type AccountHeaderRepository,
  accountHeaderRepoSymbol,
} from '../../../model/repository.ts';
import { parsePrismaError } from './prisma.ts';

type AccountHeaderData = Awaited<
  ReturnType<
    typeof prismaClient.accountHeader.findMany<{ include: { medium: true } }>
  >
>;

export class PrismaAccountHeaderRepository implements AccountHeaderRepository {
  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  async create(
    accountID: AccountID,
    mediumID: MediumID,
  ): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.accountHeader.upsert({
        where: { accountId: accountID },
        create: { accountId: accountID, mediumId: mediumID },
        update: { mediumId: mediumID },
      });
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
    return Result.ok(undefined);
  }

  async delete(accountID: AccountID): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.accountHeader.delete({
        where: {
          accountId: accountID,
        },
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
  }

  async findByID(accountID: AccountID): Promise<Result.Result<Error, Medium>> {
    try {
      const res = await this.#prisma.accountHeader.findUniqueOrThrow({
        where: {
          accountId: accountID,
        },
        include: {
          medium: true,
        },
      });

      return Result.ok(this.fromPrismaData([res]));
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
  }

  async findByIDs(
    accountIDs: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, Medium>>> {
    try {
      const res = await this.#prisma.accountHeader.findMany({
        where: {
          accountId: {
            in: accountIDs as AccountID[],
          },
        },
        include: {
          medium: true,
        },
      });
      return Result.ok(
        new Map(
          res.map((v) => [v.accountId as AccountID, this.fromPrismaData([v])]),
        ),
      );
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
  }

  fromPrismaData(arg: AccountHeaderData): Medium {
    if (!arg[0]) {
      throw new AccountInternalError('Account Header parsing failed', {
        cause: null,
      });
    }
    const data = arg[0].medium;

    return Medium.reconstruct({
      id: data.id as MediumID,
      authorId: data.authorId as AccountID,
      hash: data.hash,
      mime: data.mime,
      name: data.name,
      nsfw: data.nsfw,
      thumbnailUrl: Option.fromPredicate((url: string) => url !== '')(
        data.thumbnailUrl,
      ),
      url: Option.fromPredicate((url: string) => url !== '')(data.url),
    });
  }
}
export const prismaAccountHeaderRepo = (prisma: PrismaClient) =>
  Ether.newEther(
    accountHeaderRepoSymbol,
    () => new PrismaAccountHeaderRepository(prisma),
  );
