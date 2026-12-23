import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import type { Account } from '../../accounts/model/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import { NoteInsufficientPermissionError } from '../model/errors.ts';
import { NotePostAction, NotePostPolicy } from './notePostPolicy.ts';

const authorID = generateDummyID<Account>(new Date('2024-01-01T00:00:00Z'));
const otherID = generateDummyID<Account>(new Date('2024-01-02T00:00:00Z'));
const author = { kind: 'account', accountId: authorID } as const;
const active = { isAuthorFrozen: false, isAuthorActivated: true };

describe('NotePostPolicy', () => {
  it('allows an active author', () => {
    const res = NotePostPolicy.authorize(
      author,
      NotePostAction.create,
      authorID,
      active,
    );

    expect(Result.isOk(res)).toBe(true);
  });

  it.each([
    ['a frozen author', author, { ...active, isAuthorFrozen: true }],
    ['a not activated author', author, { ...active, isAuthorActivated: false }],
    [
      'another account',
      { kind: 'account', accountId: otherID } as const,
      active,
    ],
    ['an anonymous principal', { kind: 'anonymous' } as const, active],
  ])('denies %s', (_, principal, context) => {
    const res = NotePostPolicy.authorize(
      principal,
      NotePostAction.create,
      authorID,
      context,
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      NoteInsufficientPermissionError,
    );
  });
});
