import { Result } from '@mikuroxina/mini-fn';
import { beforeEach, describe, expect, it } from 'vitest';

import { InMemoryMediaRepository } from '../../drive/adaptor/repository/dummy.ts';
import {
  dummyMedium,
  dummyNSFWMedium,
  dummyOtherMedium,
  generateDummyMedium,
} from '../../drive/testData/testData.ts';
import { dummyMediaModuleFacade } from '../../intermodule/media.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryAccountAvatarRepository } from '../adaptor/repository/dummy/avatar.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { generateDummyAccount, principalOf } from '../testData/testData.ts';
import { AccountAvatarService } from './avatar.ts';

const owner = dummyMedium.getAuthorId();
const ownerAccount = generateDummyAccount({ id: owner });
const otherAccount = generateDummyAccount({ name: '@other@example.com' });
const frozenAccount = generateDummyAccount({
  name: '@frozen@example.com',
  frozen: 'frozen',
});
const notActivatedAccount = generateDummyAccount({
  name: '@inactive@example.com',
  status: 'notActivated',
});

describe('AccountAvatarService', () => {
  const avatarRepository = new InMemoryAccountAvatarRepository();
  const accountRepository = new InMemoryAccountRepository();
  beforeEach(() => {
    avatarRepository.reset([dummyMedium, dummyNSFWMedium, dummyOtherMedium]);
    accountRepository.reset([
      ownerAccount,
      otherAccount,
      frozenAccount,
      notActivatedAccount,
    ]);
  });

  const mediaRepository = new InMemoryMediaRepository([
    dummyMedium,
    dummyNSFWMedium,
    dummyOtherMedium,
  ]);
  const mediaModule = dummyMediaModuleFacade(mediaRepository);
  const service = new AccountAvatarService(
    avatarRepository,
    accountRepository,
    mediaModule,
  );

  it('should set account avatar image', async () => {
    const res = await service.create(
      principalOf(ownerAccount),
      owner,
      dummyMedium.getId(),
    );
    expect(Result.isOk(res)).toBe(true);
  });

  it('should not set account avatar image if medium is NSFW', async () => {
    const res = await service.create(
      principalOf(ownerAccount),
      owner,
      dummyNSFWMedium.getId(),
    );
    expect(Result.isErr(res)).toBe(true);
  });

  it('should replace the avatar image which is already set', async () => {
    await service.create(principalOf(ownerAccount), owner, dummyMedium.getId());
    const next = generateDummyMedium({ authorId: owner });
    await mediaRepository.create(next);
    avatarRepository.reset(
      [dummyMedium, next],
      [{ accountID: owner, mediumID: dummyMedium.getId() }],
    );

    const res = await service.create(
      principalOf(ownerAccount),
      owner,
      next.getId(),
    );

    expect(Result.isOk(res)).toBe(true);
    const current = await service.fetchByAccountID(owner);
    expect(Result.unwrap(current).getId()).toBe(next.getId());
  });

  it('should unset account avatar image', async () => {
    await service.create(principalOf(ownerAccount), owner, dummyMedium.getId());

    const res = await service.delete(principalOf(ownerAccount), owner);
    expect(Result.isOk(res)).toBe(true);
  });

  it("should fetch account's avatar image", async () => {
    await service.create(principalOf(ownerAccount), owner, dummyMedium.getId());

    const res = await avatarRepository.findByID(owner);
    expect(Result.isOk(res)).toBe(true);
    expect(Result.unwrap(res).getId()).toBe(dummyMedium.getId());
  });

  it('set: actor must same as target account', async () => {
    const res = await service.create(
      principalOf(otherAccount),
      owner,
      dummyMedium.getId(),
    );
    expect(Result.unwrapErr(res)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
  });

  it('set: medium author must same as actor', async () => {
    const res = await service.create(
      principalOf(ownerAccount),
      owner,
      dummyOtherMedium.getId(),
    );
    expect(Result.unwrapErr(res)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
  });

  it('unset: actor must same as target account', async () => {
    await service.create(principalOf(ownerAccount), owner, dummyMedium.getId());

    const res = await service.delete(principalOf(otherAccount), owner);
    expect(Result.unwrapErr(res)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
    expect(Result.isOk(await avatarRepository.findByID(owner))).toBe(true);
  });

  it.each([
    {
      title: 'an anonymous principal',
      principal: { kind: 'anonymous' } as const,
      target: owner,
    },
    {
      title: 'a frozen actor',
      principal: principalOf(frozenAccount),
      target: frozenAccount.getID(),
    },
    {
      title: 'a not activated actor',
      principal: principalOf(notActivatedAccount),
      target: notActivatedAccount.getID(),
    },
  ])('cannot set or unset with $title', async ({ principal, target }) => {
    const setRes = await service.create(principal, target, dummyMedium.getId());
    const unsetRes = await service.delete(principal, target);

    expect(Result.unwrapErr(setRes)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
    expect(Result.unwrapErr(unsetRes)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
  });
});
