import { Option } from '@mikuroxina/mini-fn';
import type { AccountRole } from '../../../model/account.ts';

export const toRoleValue = (role: AccountRole): number =>
  (
    {
      normal: 0,
      moderator: 1,
      admin: 2,
    } satisfies Record<AccountRole, number>
  )[role];

/** Returns none for an unknown value, because callers differ in whether they report it. */
export const fromRoleValue = (value: number): Option.Option<AccountRole> => {
  const role = (
    {
      0: 'normal',
      1: 'moderator',
      2: 'admin',
    } satisfies Record<number, AccountRole>
  )[value];
  return role === undefined ? Option.none() : Option.some(role);
};
