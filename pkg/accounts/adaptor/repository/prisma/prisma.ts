import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { prismaClient } from '../../../../adaptors/prisma.ts';
import {
  Prisma,
  type PrismaClient,
} from '../../../../adaptors/prisma/client.ts';
import {
  Account,
  type AccountFrozen,
  type AccountID,
  type AccountName,
  type AccountRole,
  type AccountSilenced,
  type AccountStatus,
} from '../../../model/account.ts';
import {
  AccountInternalError,
  AccountMailAddressAlreadyInUseError,
  AccountNameAlreadyInUseError,
  AccountNotFoundError,
} from '../../../model/errors.ts';
import { AccountFollow } from '../../../model/follow.ts';
import {
  type AccountFollowCount,
  type AccountFollowRepository,
  type AccountRepository,
  type AccountVerifyTokenRepository,
  accountRepoSymbol,
  followRepoSymbol,
  verifyTokenRepoSymbol,
} from '../../../model/repository.ts';
import { VerifyToken } from '../../../model/verifyToken.ts';
import { fromRoleValue, toRoleValue } from './role.ts';

type AccountPrismaArgs = Awaited<
  ReturnType<typeof prismaClient.account.findUnique>
>;

export class PrismaAccountRepository implements AccountRepository {
  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  async create(account: Account): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.$transaction(async (tx) => {
        await tx.account.create({ data: this.toPrismaArgs(account) });
        await this.#rejectDuplicateOfFrozen(tx, account);
      });
    } catch (e) {
      return Result.err(
        e instanceof AccountNameAlreadyInUseError ||
          e instanceof AccountMailAddressAlreadyInUseError
          ? e
          : parsePrismaError(e),
      );
    }

    return Result.ok(undefined);
  }

  async findByID(id: AccountID): Promise<Option.Option<Account>> {
    const res = await this.#prisma.account.findUnique({
      where: {
        id: id,
        deletedAt: null,
      },
    });
    if (!res) {
      return Option.none();
    }

    return Option.some(this.fromPrismaArgs(res));
  }

  async findManyByID(
    id: readonly AccountID[],
  ): Promise<Result.Result<Error, Account[]>> {
    const res = await this.#prisma.account.findMany({
      where: {
        id: {
          in: id as AccountID[],
        },
        deletedAt: null,
      },
    });

    return Result.ok(res.map((a) => this.fromPrismaArgs(a)));
  }

  async findByMail(mail: string): Promise<Option.Option<Account>> {
    const res = await this.#prisma.account.findUnique({
      where: {
        mail: mail,
        deletedAt: null,
      },
    });
    if (!res) {
      return Option.none();
    }
    return Option.some(this.fromPrismaArgs(res));
  }

  async findByName(name: string): Promise<Option.Option<Account>> {
    const res = await this.#prisma.account.findUnique({
      where: {
        name: name,
        deletedAt: null,
      },
    });
    if (!res) {
      return Option.none();
    }
    return Option.some(this.fromPrismaArgs(res));
  }

  async edit(account: Account): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.$transaction(async (tx) => {
        await tx.account.update({
          where: { id: account.getID() },
          data: this.toPrismaArgs(account),
        });
        await this.#rejectDuplicateOfFrozen(tx, account);
      });
    } catch (e) {
      if (
        e instanceof AccountNameAlreadyInUseError ||
        e instanceof AccountMailAddressAlreadyInUseError
      ) {
        return Result.err(e);
      }
      // NOTE: A name never changes, so only the mail address can conflict here.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        return Result.err(
          new AccountMailAddressAlreadyInUseError(
            'mail address is already in use',
            { cause: e },
          ),
        );
      }
      return Result.err(parsePrismaError(e));
    }

    return Result.ok(undefined);
  }

  // Checked after writing: the unique constraints make the write wait for a freeze moving the same name or mail address, and only then is the moved row visible.
  async #rejectDuplicateOfFrozen(
    tx: Prisma.TransactionClient,
    account: Account,
  ): Promise<void> {
    const frozen = await tx.frozenAccount.findFirst({
      where: { OR: [{ name: account.getName() }, { mail: account.getMail() }] },
    });
    if (frozen === null) {
      return;
    }
    throw frozen.name === account.getName()
      ? new AccountNameAlreadyInUseError('account name is already in use', {
          cause: null,
        })
      : new AccountMailAddressAlreadyInUseError(
          'mail address is already in use',
          { cause: null },
        );
  }

  private toPrismaArgs(account: Account): Prisma.AccountCreateInput {
    const role = toRoleValue(account.getRole());

    const status = account.isActivated() ? 0 : 1;
    const frozen = account.isFrozen() ? 1 : 0;
    const silenced = account.isSilenced() ? 1 : 0;

    return {
      id: account.getID(),
      name: account.getName(),
      nickname: account.getNickname(),
      mail: account.getMail(),
      passphraseHash: account.getPassphraseHash() ?? '',
      bio: account.getBio(),
      role: role,
      frozen: frozen,
      silenced: silenced,
      status: status,
      createdAt: account.getCreatedAt(),
      updatedAt: account.getUpdatedAt() ?? null,
      deletedAt: account.getDeletedAt() ?? null,
    };
  }

  private fromPrismaArgs(args: AccountPrismaArgs): Account {
    if (args === null) {
      throw new Error('failed to serialize');
    }
    const role = Option.unwrapOr<AccountRole>('normal')(
      fromRoleValue(args.role),
    );

    const status =
      (
        {
          0: 'active',
          1: 'notActivated',
        } satisfies Record<number, AccountStatus>
      )[args.status] ?? 'active';

    const frozen =
      (
        {
          0: 'normal',
          1: 'frozen',
        } satisfies Record<number, AccountFrozen>
      )[args.frozen] ?? 'normal';

    const silenced =
      (
        {
          1: 'silenced',
          0: 'normal',
        } satisfies Record<number, AccountSilenced>
      )[args.silenced] ?? 'normal';

    return Account.reconstruct({
      id: args.id as AccountID,
      name: args.name as AccountName,
      nickname: args.nickname,
      mail: args.mail,
      passphraseHash:
        args.passphraseHash === null ? undefined : args.passphraseHash,
      bio: args.bio,
      role: role,
      frozen: frozen,
      silenced: silenced,
      status: status,
      createdAt: args.createdAt,
      deletedAt: args.deletedAt === null ? undefined : args.deletedAt,
      updatedAt: args.updatedAt === null ? undefined : args.updatedAt,
    });
  }
}
export const prismaAccountRepo = (client: PrismaClient) =>
  Ether.newEther(accountRepoSymbol, () => new PrismaAccountRepository(client));

export class PrismaAccountVerifyTokenRepository implements AccountVerifyTokenRepository {
  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  async create(
    accountID: AccountID,
    token: string,
    expire: Date,
  ): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.accountVerifyToken.upsert({
        where: {
          accountId: accountID,
        },
        create: {
          accountId: accountID,
          token: token,
          expiresAt: expire,
        },
        update: {
          token: token,
          expiresAt: expire,
        },
      });
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
    return Result.ok(undefined);
  }

  async findByID(id: AccountID): Promise<Option.Option<VerifyToken>> {
    const res = await this.#prisma.accountVerifyToken.findUnique({
      where: {
        accountId: id,
      },
    });

    if (!res) {
      return Option.none();
    }
    return Option.some(
      VerifyToken.reconstruct({
        accountID: id,
        token: res.token,
        expire: res.expiresAt,
      }),
    );
  }

  async delete(id: AccountID): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.accountVerifyToken.delete({
        where: {
          accountId: id,
        },
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
  }
}
export const prismaVerifyTokenRepo = (client: PrismaClient) =>
  Ether.newEther(
    verifyTokenRepoSymbol,
    () => new PrismaAccountVerifyTokenRepository(client),
  );

interface AccountFollowPrismaArgs {
  fromId: string;
  toId: string;
  createdAt: Date;
  deletedAt: Date | null;
}

export class PrismaAccountFollowRepository implements AccountFollowRepository {
  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  async follow(follow: AccountFollow): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.following.upsert({
        where: {
          fromId_toId: {
            fromId: follow.getFromID(),
            toId: follow.getTargetID(),
          },
        },
        update: {
          deletedAt: null,
        },
        create: {
          fromId: follow.getFromID(),
          toId: follow.getTargetID(),
        },
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
  }

  async unfollow(follow: AccountFollow): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.following.update({
        where: {
          fromId_toId: {
            fromId: follow.getFromID(),
            toId: follow.getTargetID(),
          },
        },
        data: {
          deletedAt: Option.isNone(follow.getDeletedAt())
            ? undefined
            : Option.unwrap(follow.getDeletedAt()),
        },
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
  }

  async fetchAllFollowers(
    accountID: AccountID,
  ): Promise<Result.Result<Error, AccountFollow[]>> {
    const res = await this.#prisma.following.findMany({
      where: {
        toId: accountID,
        deletedAt: null,
      },
    });
    return Result.ok(res.map((f) => this.fromPrismaArgs(f)));
  }
  async fetchAllFollowing(
    accountID: AccountID,
  ): Promise<Result.Result<Error, AccountFollow[]>> {
    const res = await this.#prisma.following.findMany({
      where: {
        fromId: accountID,
        deletedAt: null,
      },
    });
    return Result.ok(res.map((f) => this.fromPrismaArgs(f)));
  }

  async fetchOrderedFollowers(
    accountID: AccountID,
    limit: number,
  ): Promise<Result.Result<Error, AccountFollow[]>> {
    const res = await this.#prisma.following.findMany({
      where: {
        toId: accountID,
        deletedAt: null,
      },
      take: limit,
      orderBy: {
        createdAt: 'desc',
      },
    });
    return Result.ok(res.map((f) => this.fromPrismaArgs(f)));
  }

  async fetchOrderedFollowing(
    accountID: AccountID,
    limit: number,
  ): Promise<Result.Result<Error, AccountFollow[]>> {
    const res = await this.#prisma.following.findMany({
      where: {
        fromId: accountID,
        deletedAt: null,
      },
      take: limit,
      orderBy: {
        createdAt: 'desc',
      },
    });
    return Result.ok(res.map((f) => this.fromPrismaArgs(f)));
  }

  async followCount(
    accountID: AccountID,
  ): Promise<Result.Result<Error, AccountFollowCount>> {
    try {
      const followers = await this.#prisma.following.count({
        where: {
          toId: accountID,
          deletedAt: null,
        },
      });
      const following = await this.#prisma.following.count({
        where: {
          fromId: accountID,
          deletedAt: null,
        },
      });
      return Result.ok({
        followers,
        following,
      });
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
  }

  async followCounts(
    accountIDs: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, AccountFollowCount>>> {
    try {
      const followers = await this.#prisma.following.groupBy({
        by: ['toId'],
        where: {
          toId: { in: accountIDs as AccountID[] },
          deletedAt: null,
        },
        _count: { _all: true },
      });
      const following = await this.#prisma.following.groupBy({
        by: ['fromId'],
        where: {
          fromId: { in: accountIDs as AccountID[] },
          deletedAt: null,
        },
        _count: { _all: true },
      });

      const followersByID = new Map(
        followers.map((v) => [v.toId, v._count._all]),
      );
      const followingByID = new Map(
        following.map((v) => [v.fromId, v._count._all]),
      );

      return Result.ok(
        new Map(
          accountIDs.map((id) => [
            id,
            {
              followers: followersByID.get(id) ?? 0,
              following: followingByID.get(id) ?? 0,
            },
          ]),
        ),
      );
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
  }

  private fromPrismaArgs(args: AccountFollowPrismaArgs): AccountFollow {
    return AccountFollow.reconstruct({
      fromID: args.fromId as AccountID,
      targetID: args.toId as AccountID,
      createdAt: args.createdAt,
      deletedAt:
        args.deletedAt === null ? Option.none() : Option.some(args.deletedAt),
    });
  }
}
export const prismaFollowRepo = (client: PrismaClient) =>
  Ether.newEther(
    followRepoSymbol,
    () => new PrismaAccountFollowRepository(client),
  );

export const parsePrismaError = (e: unknown): Error => {
  // NOTE: cf. prisma error reference: https://www.prisma.io/docs/orm/reference/error-reference
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    switch (e.code) {
      case 'P2001':
        return new AccountNotFoundError(e.message, { cause: e });
      case 'P2015':
        return new AccountNotFoundError(e.message, { cause: e });
      case 'P2018':
        return new AccountNotFoundError(e.message, { cause: e });
      case 'P2025':
        return new AccountNotFoundError(e.message, { cause: e });
      default:
        return new AccountInternalError(e.message, { cause: e });
    }
  }
  return new AccountInternalError('unknown error', { cause: e });
};
