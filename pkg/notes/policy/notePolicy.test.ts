import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import type { Account, AccountID } from '../../accounts/model/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import { NoteNotFoundError } from '../model/errors.ts';
import type { NoteVisibility } from '../model/note.ts';
import { generateDummyNote } from '../testData/testData.ts';
import {
  NoteAction,
  NotePolicy,
  type NoteReadContext,
  requiredFollowRelation,
} from './notePolicy.ts';

const authorID = generateDummyID<Account>(new Date('2024-01-01T00:00:00Z'));
const otherID = generateDummyID<Account>(new Date('2024-01-02T00:00:00Z'));

const viewers = {
  anonymous: { principal: { kind: 'anonymous' }, isFollowingAuthor: false },
  author: {
    principal: { kind: 'account', accountId: authorID },
    isFollowingAuthor: false,
  },
  follower: {
    principal: { kind: 'account', accountId: otherID },
    isFollowingAuthor: true,
  },
  stranger: {
    principal: { kind: 'account', accountId: otherID },
    isFollowingAuthor: false,
  },
} satisfies {
  [name: string]: {
    principal: Principal<AccountID>;
    isFollowingAuthor: boolean;
  };
};
type Viewer = keyof typeof viewers;

const cases: [NoteVisibility, Viewer, boolean][] = [
  ['PUBLIC', 'anonymous', true],
  ['PUBLIC', 'author', true],
  ['PUBLIC', 'follower', true],
  ['PUBLIC', 'stranger', true],
  ['HOME', 'anonymous', true],
  ['HOME', 'author', true],
  ['HOME', 'follower', true],
  ['HOME', 'stranger', true],
  ['FOLLOWERS', 'anonymous', false],
  ['FOLLOWERS', 'author', true],
  ['FOLLOWERS', 'follower', true],
  ['FOLLOWERS', 'stranger', false],
  ['DIRECT', 'anonymous', false],
  ['DIRECT', 'author', false],
  ['DIRECT', 'follower', false],
  ['DIRECT', 'stranger', false],
];

// NOTE: follower is omitted because whether the viewer follows the author is what this check decides to fetch.
const followCheckCases: [NoteVisibility, Viewer, boolean][] = [
  ['PUBLIC', 'anonymous', false],
  ['PUBLIC', 'author', false],
  ['PUBLIC', 'stranger', false],
  ['HOME', 'anonymous', false],
  ['HOME', 'author', false],
  ['HOME', 'stranger', false],
  ['FOLLOWERS', 'anonymous', false],
  ['FOLLOWERS', 'author', false],
  ['FOLLOWERS', 'stranger', true],
  ['DIRECT', 'anonymous', false],
  ['DIRECT', 'author', false],
  ['DIRECT', 'stranger', false],
];

const noteOf = (visibility: NoteVisibility) =>
  generateDummyNote({ authorID, visibility });

const activeAuthor: NoteReadContext = {
  isAuthorFrozen: false,
  isFollowingAuthor: false,
};

describe('NotePolicy', () => {
  it.each(cases)(
    '%s note read by %s: allowed=%s',
    (visibility, viewer, allowed) => {
      const { principal, isFollowingAuthor } = viewers[viewer];

      const res = NotePolicy.authorize(
        principal,
        NoteAction.read,
        noteOf(visibility),
        { isAuthorFrozen: false, isFollowingAuthor },
      );

      expect(Result.isOk(res)).toBe(allowed);
    },
  );

  it('returns a scope bound to the note and principal', () => {
    const note = noteOf('PUBLIC');
    const { principal } = viewers.stranger;

    const res = NotePolicy.authorize(
      principal,
      NoteAction.read,
      note,
      activeAuthor,
    );

    const scope = Result.unwrap(res);
    expect(scope.getNoteID()).toBe(note.getID());
    expect(scope.getPrincipal()).toStrictEqual(principal);
  });

  it('rejects deleted notes even for the author', () => {
    const note = generateDummyNote({
      authorID,
      visibility: 'PUBLIC',
      deletedAt: Option.some(new Date('2024-01-03T00:00:00Z')),
    });

    const res = NotePolicy.authorize(
      viewers.author.principal,
      NoteAction.read,
      note,
      activeAuthor,
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(NoteNotFoundError);
  });

  it('rejects notes of frozen authors even for the author', () => {
    const res = NotePolicy.authorize(
      viewers.author.principal,
      NoteAction.read,
      noteOf('PUBLIC'),
      { isAuthorFrozen: true, isFollowingAuthor: false },
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(NoteNotFoundError);
  });

  it('returns the same error as a missing note when denied', () => {
    const res = NotePolicy.authorize(
      viewers.anonymous.principal,
      NoteAction.read,
      noteOf('FOLLOWERS'),
      activeAuthor,
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(NoteNotFoundError);
  });
});

describe('requiredFollowRelation', () => {
  it('requires the follow from the viewer to the author for a FOLLOWERS note read by another account', () => {
    const res = requiredFollowRelation(
      viewers.stranger.principal,
      noteOf('FOLLOWERS'),
    );

    expect(Option.unwrap(res)).toStrictEqual({
      fromID: otherID,
      targetID: authorID,
    });
  });

  it.each(followCheckCases)(
    '%s note read by %s: requires follow=%s',
    (visibility, viewer, required) => {
      const res = requiredFollowRelation(
        viewers[viewer].principal,
        noteOf(visibility),
      );

      expect(Option.isSome(res)).toBe(required);
    },
  );
});
