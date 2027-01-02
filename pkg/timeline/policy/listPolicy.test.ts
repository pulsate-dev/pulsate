import { Option, Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';
import type { Account } from '../../accounts/model/account.ts';
import { generateDummyID } from '../../internal/id/dummy.ts';
import {
  ListNotFoundError,
  TimelineInsufficientPermissionError,
} from '../model/errors.ts';
import { generateDummyList } from '../testData/testData.ts';
import {
  ListAction,
  type ListActorState,
  type ListContext,
  ListPolicy,
} from './listPolicy.ts';

const ownerID = generateDummyID<Account>();
const otherID = generateDummyID<Account>();
const owner = { kind: 'account', accountId: ownerID } as const;
const other = { kind: 'account', accountId: otherID } as const;
const anonymous = { kind: 'anonymous' } as const;

const publicList = generateDummyList({
  ownerId: ownerID,
  publicity: 'PUBLIC',
});
const privateList = generateDummyList({
  ownerId: ownerID,
  publicity: 'PRIVATE',
});

const contextOf = (overrides: Partial<ListActorState> = {}): ListContext => ({
  actor: Option.some({
    id: ownerID,
    isFrozen: false,
    isActivated: true,
    ...overrides,
  }),
});
const noActor: ListContext = { actor: Option.none() };

describe('ListPolicy List.List:read', () => {
  it.each([
    ['the owner', owner],
    ['another account', other],
    ['an anonymous principal', anonymous],
  ])('allows %s to read a public list', (_, principal) => {
    const res = ListPolicy.authorize(
      principal,
      ListAction.read,
      publicList,
      noActor,
    );

    expect(Result.isOk(res)).toBe(true);
  });

  it('allows the owner to read a private list', () => {
    const res = ListPolicy.authorize(
      owner,
      ListAction.read,
      privateList,
      noActor,
    );

    expect(Result.isOk(res)).toBe(true);
  });

  it.each([
    ['another account', other],
    ['an anonymous principal', anonymous],
  ])('hides a private list from %s', (_, principal) => {
    const res = ListPolicy.authorize(
      principal,
      ListAction.read,
      privateList,
      noActor,
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(ListNotFoundError);
  });
});

describe.each([
  ListAction.create,
  ListAction.edit,
  ListAction.delete,
  ListAction.appendMember,
  ListAction.removeMember,
])('ListPolicy %s', (action) => {
  it.each([
    ['public', publicList],
    ['private', privateList],
  ])('allows the owner of a %s list', (_, list) => {
    const res = ListPolicy.authorize(owner, action, list, contextOf());

    expect(Result.isOk(res)).toBe(true);
  });

  it.each([
    ['another account', other, contextOf({ id: otherID })],
    ['an anonymous principal', anonymous, noActor],
  ])('rejects %s', (_, principal, context) => {
    const publicRes = ListPolicy.authorize(
      principal,
      action,
      publicList,
      context,
    );
    const privateRes = ListPolicy.authorize(
      principal,
      action,
      privateList,
      context,
    );

    expect(Result.unwrapErr(publicRes)).toBeInstanceOf(
      TimelineInsufficientPermissionError,
    );
    expect(Result.unwrapErr(privateRes)).toBeInstanceOf(ListNotFoundError);
  });

  it.each([
    ['is frozen', contextOf({ isFrozen: true })],
    ['is not activated', contextOf({ isActivated: false })],
    ['has no loaded state', noActor],
    ['has the state of another account', contextOf({ id: otherID })],
  ])('rejects the owner who %s', (_, context) => {
    const res = ListPolicy.authorize(owner, action, publicList, context);

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      TimelineInsufficientPermissionError,
    );
  });
});
