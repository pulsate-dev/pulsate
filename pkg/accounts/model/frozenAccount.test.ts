import { describe, expect, it } from 'vitest';
import { generateDummyID } from '../../internal/id/dummy.ts';
import type { Account } from './account.ts';
import {
  type CreateFrozenAccountArgs,
  FrozenAccount,
} from './frozenAccount.ts';

const exampleInput = {
  id: generateDummyID<Account>(),
  name: '@johndoe@social.example.com',
  mail: 'test@mail.example.com',
  passphraseHash: 'leknflkwnrigohidvlk',
  role: 'moderator',
  frozenAt: new Date('2023-09-10T00:00:00.000Z'),
} as const satisfies CreateFrozenAccountArgs;
const actor = generateDummyID<Account>();

describe('FrozenAccount', () => {
  it('get account property', () => {
    const account = FrozenAccount.new(exampleInput, actor);

    expect(account.getID()).toBe(exampleInput.id);
    expect(account.getName()).toBe(exampleInput.name);
    expect(account.getMail()).toBe(exampleInput.mail);
    expect(account.getPassphraseHash()).toBe(exampleInput.passphraseHash);
    expect(account.getRole()).toBe(exampleInput.role);
    expect(account.getFrozenAt()).toBe(exampleInput.frozenAt);
  });

  it('new() generates an account.admin.frozen event dated at the freeze', () => {
    const account = FrozenAccount.new(exampleInput, actor);

    expect(account.pullEvents()).toStrictEqual([
      expect.objectContaining({
        eventName: 'account.admin.frozen',
        target: exampleInput.id,
        actor,
        occurredAt: exampleInput.frozenAt,
      }),
    ]);
    expect(account.pullEvents()).toStrictEqual([]);
  });

  it('reconstruct() generates no event', () => {
    const account = FrozenAccount.reconstruct(exampleInput);

    expect(account.pullEvents()).toStrictEqual([]);
  });
});
