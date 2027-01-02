import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { prismaClient } from '../../../../adaptors/prisma.ts';
import type { PrismaClient } from '../../../../adaptors/prisma/client.ts';
import type {
  AccountID,
  AccountName,
  AccountRole,
} from '../../../model/account.ts';
import { FrozenAccount } from '../../../model/frozenAccount.ts';
import {
  type FrozenAccountRepository,
  frozenAccountRepoSymbol,
} from '../../../model/repository.ts';
import { accountModuleLogger } from '../../logger.ts';
import { parsePrismaError } from './prisma.ts';
import { fromRoleValue, toRoleValue } from './role.ts';

type FrozenAccountPrismaArgs = NonNullable<
  Awaited<ReturnType<typeof prismaClient.frozenAccount.findUnique>>
>;

export class PrismaFrozenAccountRepository implements FrozenAccountRepository {
  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  async create(account: FrozenAccount): Promise<Result.Result<Error, void>> {
    const role = toRoleValue(account.getRole());

    try {
      await this.#prisma.frozenAccount.create({
        data: {
          id: account.getID(),
          name: account.getName(),
          mail: account.getMail(),
          passphraseHash: account.getPassphraseHash() ?? null,
          role,
          frozenAt: account.getFrozenAt(),
        },
      });
    } catch (e) {
      return Result.err(parsePrismaError(e));
    }
    return Result.ok(undefined);
  }

  async findByID(id: AccountID): Promise<Option.Option<FrozenAccount>> {
    const res = await this.#prisma.frozenAccount.findUnique({ where: { id } });
    return res ? Option.some(this.#fromPrismaArgs(res)) : Option.none();
  }

  async findByName(name: string): Promise<Option.Option<FrozenAccount>> {
    const res = await this.#prisma.frozenAccount.findUnique({
      where: { name },
    });
    return res ? Option.some(this.#fromPrismaArgs(res)) : Option.none();
  }

  async findByMail(mail: string): Promise<Option.Option<FrozenAccount>> {
    const res = await this.#prisma.frozenAccount.findUnique({
      where: { mail },
    });
    return res ? Option.some(this.#fromPrismaArgs(res)) : Option.none();
  }

  #fromPrismaArgs(args: FrozenAccountPrismaArgs): FrozenAccount {
    const role = fromRoleValue(args.role);

    if (Option.isNone(role)) {
      accountModuleLogger.warn(
        `Unknown role value: ${args.role} for FrozenAccount id: ${args.id}, falling back to 'normal'`,
      );
    }

    return FrozenAccount.reconstruct({
      id: args.id as AccountID,
      name: args.name as AccountName,
      mail: args.mail,
      passphraseHash: args.passphraseHash ?? undefined,
      role: Option.unwrapOr<AccountRole>('normal')(role),
      frozenAt: args.frozenAt,
    });
  }
}
export const prismaFrozenAccountRepo = (client: PrismaClient) =>
  Ether.newEther(
    frozenAccountRepoSymbol,
    () => new PrismaFrozenAccountRepository(client),
  );
