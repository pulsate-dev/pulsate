import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';
import type { Account } from '../../accounts/model/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import {
  dummyDirectNote,
  dummyFollowersNote,
  dummyHomeNote,
  dummyNoteAuthorID,
  dummyPublicNote,
} from '../testData/testData.ts';
import {
  requiresFollowRelation,
  TimelineNoteAction,
  TimelineNotePolicy,
} from './timelineNotePolicy.ts';

const author = { kind: 'account', accountId: dummyNoteAuthorID } as const;
const other = {
  kind: 'account',
  accountId: generateDummyID<Account>(),
} as const;
const anonymous = { kind: 'anonymous' } as const;

describe('TimelineNotePolicy', () => {
  it.each([
    ['author', 'PUBLIC', author, dummyPublicNote, false, true],
    ['author', 'HOME', author, dummyHomeNote, false, true],
    ['author', 'FOLLOWERS', author, dummyFollowersNote, false, true],
    ['author', 'DIRECT', author, dummyDirectNote, false, true],
    ['follower', 'PUBLIC', other, dummyPublicNote, true, true],
    ['follower', 'HOME', other, dummyHomeNote, true, true],
    ['follower', 'FOLLOWERS', other, dummyFollowersNote, true, true],
    ['follower', 'DIRECT', other, dummyDirectNote, true, false],
    ['non-follower', 'PUBLIC', other, dummyPublicNote, false, true],
    ['non-follower', 'HOME', other, dummyHomeNote, false, true],
    ['non-follower', 'FOLLOWERS', other, dummyFollowersNote, false, false],
    ['non-follower', 'DIRECT', other, dummyDirectNote, false, false],
    ['anonymous', 'PUBLIC', anonymous, dummyPublicNote, false, true],
    ['anonymous', 'HOME', anonymous, dummyHomeNote, false, true],
    ['anonymous', 'FOLLOWERS', anonymous, dummyFollowersNote, false, false],
    ['anonymous', 'DIRECT', anonymous, dummyDirectNote, false, false],
  ] as const)(
    '%s reading a %s note',
    (_, __, principal, note, isFollowingAuthor, expected) => {
      const res = TimelineNotePolicy.authorize(
        principal,
        TimelineNoteAction.read,
        note,
        { isFollowingAuthor },
      );

      expect(Result.isOk(res)).toBe(expected);
    },
  );
});

describe('requiresFollowRelation', () => {
  it('is required only for followers-only notes of other accounts', () => {
    expect(requiresFollowRelation(other, dummyFollowersNote)).toBe(true);
    expect(requiresFollowRelation(other, dummyPublicNote)).toBe(false);
    expect(requiresFollowRelation(author, dummyFollowersNote)).toBe(false);
    expect(requiresFollowRelation(anonymous, dummyFollowersNote)).toBe(false);
  });
});
