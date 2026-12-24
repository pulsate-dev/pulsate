import { Ether, Option, Result } from '@mikuroxina/mini-fn';
import type { prismaClient } from '../../../../adaptors/prisma.ts';
import {
  Prisma,
  type PrismaClient,
} from '../../../../adaptors/prisma/client.ts';
import type {
  AccountID,
  AccountName,
  AccountRole,
} from '../../../model/account.ts';
import { AccountAlreadyFrozenError } from '../../../model/errors.ts';
import { FrozenAccount } from '../../../model/frozenAccount.ts';
import {
  type FrozenAccountRepository,
  frozenAccountRepoSymbol,
} from '../../../model/repository.ts';
import { accountModuleLogger } from '../../logger.ts';
import { parsePrismaError } from './prisma.ts';
import { fromRoleValue } from './role.ts';

type FrozenAccountPrismaArgs = NonNullable<
  Awaited<ReturnType<typeof prismaClient.frozenAccount.findUnique>>
>;

// A large account can take longer than the 5 seconds Prisma allows by default.
const TRANSACTION_TIMEOUT_MS = 60_000;

/** What remains of a post once the media of the account are gone. */
const hasNothingLeft = (
  post: Prisma.Sql,
  attachment: Prisma.Sql,
  attachedTo: Prisma.Sql,
  id: AccountID,
) => Prisma.sql`
  ${post}.text = '' AND ${post}.contents_warning_comment = ''
  AND NOT EXISTS (
    SELECT 1 FROM ${attachment} a JOIN medium m ON m.id = a.medium_id
    WHERE a.${attachedTo} = ${post}.id
      AND a.deleted_at IS NULL AND m.author_id <> ${id}
  )`;

/**
 * Notes that are left with nothing to show when the notes and the media of the account are deleted.
 * It is recursive because a renote of such a note is left with nothing, too.
 */
const emptiedNotes = (id: AccountID) => {
  const nothingLeft = hasNothingLeft(
    Prisma.sql`n`,
    Prisma.sql`note_attachment`,
    Prisma.sql`note_id`,
    id,
  );
  return Prisma.sql`
    WITH RECURSIVE emptied AS (
      SELECT n.id FROM note o JOIN note n ON n.renote_id = o.id
      WHERE o.author_id = ${id} AND ${nothingLeft}
      UNION
      SELECT n.id FROM medium f
      JOIN note_attachment fa ON fa.medium_id = f.id
      JOIN note n ON n.id = fa.note_id
      WHERE f.author_id = ${id} AND n.renote_id IS NULL AND ${nothingLeft}
      UNION
      SELECT n.id FROM emptied e JOIN note n ON n.renote_id = e.id
      WHERE ${nothingLeft}
    )
    SELECT id FROM emptied`;
};

export class PrismaFrozenAccountRepository implements FrozenAccountRepository {
  readonly #prisma: PrismaClient;
  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  async create(account: FrozenAccount): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.$transaction((tx) => this.#move(tx, account), {
        timeout: TRANSACTION_TIMEOUT_MS,
      });
    } catch (e) {
      return Result.err(
        e instanceof AccountAlreadyFrozenError ? e : parsePrismaError(e),
      );
    }
    return Result.ok(undefined);
  }

  async #move(
    tx: Prisma.TransactionClient,
    account: FrozenAccount,
  ): Promise<void> {
    const id = account.getID();

    // Accounts related to each other would deadlock if they were frozen at the same time.
    await tx.$executeRaw`LOCK TABLE frozen_account IN SHARE ROW EXCLUSIVE MODE`;

    // Only FOR UPDATE blocks the foreign key checks of new rows. Without these locks, a row added meanwhile would lose its reference after it was judged.
    const locked =
      await tx.$queryRaw`SELECT id FROM account WHERE id = ${id} FOR UPDATE`;
    if (Array.isArray(locked) && locked.length === 0) {
      throw new AccountAlreadyFrozenError('account already frozen');
    }
    await tx.$executeRaw`SELECT id FROM note WHERE author_id = ${id} FOR UPDATE`;
    await tx.$executeRaw`SELECT id FROM medium WHERE author_id = ${id} FOR UPDATE`;
    await tx.$executeRaw`SELECT id FROM note WHERE id IN (${emptiedNotes(id)}) FOR UPDATE`;

    await tx.$executeRaw`DELETE FROM note WHERE id IN (${emptiedNotes(id)})`;
    await tx.$executeRaw`
      DELETE FROM direct_note d
      WHERE EXISTS (
        SELECT 1 FROM direct_note_attachment fa JOIN medium f ON f.id = fa.medium_id
        WHERE fa.direct_note_id = d.id AND f.author_id = ${id}
      ) AND ${hasNothingLeft(
        Prisma.sql`d`,
        Prisma.sql`direct_note_attachment`,
        Prisma.sql`direct_note_id`,
        id,
      )}`;

    // Taken from the locked row, because the mail address or the passphrase may have changed since the caller read it.
    const { name, mail, passphraseHash, role } = await tx.account.delete({
      where: { id },
    });
    await tx.frozenAccount.create({
      data: {
        id,
        name,
        mail,
        passphraseHash,
        role,
        frozenAt: account.getFrozenAt(),
      },
    });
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
