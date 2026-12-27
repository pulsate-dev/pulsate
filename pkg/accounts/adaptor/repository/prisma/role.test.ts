import { Option } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';
import { fromRoleValue, toRoleValue } from './role.ts';

const roles = [
  ['normal', 0],
  ['moderator', 1],
  ['admin', 2],
] as const;

describe('toRoleValue', () => {
  it.each(roles)('converts %s to %i', (role, value) => {
    expect(toRoleValue(role)).toBe(value);
  });
});

describe('fromRoleValue', () => {
  it.each(roles)('returns %s for %i', (role, value) => {
    expect(fromRoleValue(value)).toStrictEqual(Option.some(role));
  });

  it.each([-1, 3])('returns none for the unknown value %i', (value) => {
    expect(fromRoleValue(value)).toStrictEqual(Option.none());
  });
});
