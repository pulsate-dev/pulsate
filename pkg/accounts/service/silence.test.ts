import { Option, Result } from '@mikuroxina/mini-fn';
import {
  beforeEach,
  describe,
  expect,
  it,
  type MockedObject,
  vi,
} from 'vitest';

import type { EventPublisher } from '../../internal/event/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { AccountInsufficientPermissionError } from '../model/errors.ts';
import { generateDummyAccount, principalOf } from '../testData/testData.ts';
import { SilenceService } from './silence.ts';

const repository = new InMemoryAccountRepository();
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;
const silenceService = new SilenceService(repository, eventPublisher);

const target = generateDummyAccount({ name: '@john@example.com' });
const admin = generateDummyAccount({
  name: '@alice@example.com',
  role: 'admin',
});
const normal = generateDummyAccount({ name: '@carol@example.com' });

describe('SilenceService', () => {
  beforeEach(() => {
    repository.reset([target, admin, normal]);
    vi.clearAllMocks();
  });

  it('set account silence', async () => {
    const res = await silenceService.setSilence(
      principalOf(admin),
      '@john@example.com',
    );

    expect(Result.isOk(res)).toBe(true);
    const account = Option.unwrap(
      await repository.findByName('@john@example.com'),
    );
    expect(account.isSilenced()).toBe(true);
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'account.admin.silenced' }),
    ]);
  });

  it('unset account silence', async () => {
    await silenceService.setSilence(principalOf(admin), '@john@example.com');

    const res = await silenceService.undoSilence(
      principalOf(admin),
      '@john@example.com',
    );

    expect(Result.isOk(res)).toBe(true);
    const account = Option.unwrap(
      await repository.findByName('@john@example.com'),
    );
    expect(account.isSilenced()).toBe(false);
    expect(eventPublisher.publishMany).toHaveBeenCalledWith([
      expect.objectContaining({ eventName: 'account.admin.unsilenced' }),
    ]);
  });

  it('cannot silence if actor is not admin or moderator', async () => {
    const res = await silenceService.setSilence(
      principalOf(normal),
      '@john@example.com',
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
    expect(target.isSilenced()).toBe(false);
    expect(eventPublisher.publishMany).not.toHaveBeenCalled();
  });

  it('cannot silence as an anonymous principal', async () => {
    const res = await silenceService.setSilence(
      { kind: 'anonymous' },
      '@john@example.com',
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      AccountInsufficientPermissionError,
    );
    expect(target.isSilenced()).toBe(false);
  });
});
