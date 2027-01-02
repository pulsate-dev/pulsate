import { Option, Result } from '@mikuroxina/mini-fn';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockedObject,
  vi,
} from 'vitest';
import type { EventPublisher } from '../../internal/event/mod.ts';
import { Argon2idPasswordEncoder } from '../../internal/password/mod.ts';
import { InMemoryAccountRepository } from '../adaptor/repository/dummy/account.ts';
import { InMemoryFrozenAccountRepository } from '../adaptor/repository/dummy/frozenAccount.ts';
import type { Account } from '../model/account.ts';
import {
  AccountAuthenticationFailedError,
  AccountInsufficientPermissionError,
  AccountMailAddressAlreadyInUseError,
} from '../model/errors.ts';
import {
  generateDummyAccount,
  generateDummyFrozenAccount,
  principalOf,
} from '../testData/testData.ts';
import { EditService } from './edit.ts';
import type { SessionService } from './session.ts';

const passwordEncoder = new Argon2idPasswordEncoder();
const repository = new InMemoryAccountRepository();
const frozenAccountRepository = new InMemoryFrozenAccountRepository();
const eventPublisher = {
  publishMany: vi.fn(async () => Result.ok(undefined)),
} as const satisfies MockedObject<EventPublisher>;
const sessionService = {
  forceRevokeAccountAllSessions: vi.fn(async () => Result.ok(undefined)),
} as const satisfies Partial<MockedObject<SessionService>>;
const editService = new EditService(
  repository,
  frozenAccountRepository,
  passwordEncoder,
  eventPublisher,
  sessionService as unknown as SessionService,
);
const current = 'じゃすた・いぐざんぽぅ';

describe('EditService', () => {
  let account: Account;

  beforeEach(async () => {
    await repository.create(
      generateDummyAccount({ name: '@john@example.com' }),
    );
    const res = await repository.findByName('@john@example.com');
    if (Option.isNone(res)) return;

    account = res[1];
  });
  afterEach(() => {
    repository.reset();
    frozenAccountRepository.reset();
    vi.clearAllMocks();
  });

  describe('nickname', () => {
    it.each([
      {
        title: 'nickname',
        nickname: 'new nickname',
      },
      {
        title: 'when nickname length 256',
        nickname: 'a'.repeat(256),
      },
      {
        title: 'when nickname length 1',
        nickname: 'a',
      },
      {
        title: 'when nickname is empty (no nickname)',
        nickname: '',
      },
    ])('should be success to update $title', async ({ nickname }) => {
      //
      const updateRes = await editService.editNickname(
        principalOf(account),
        '@john@example.com',
        nickname,
      );
      expect(Result.isOk(updateRes)).toBe(true);

      expect(account.getNickname()).toBe(nickname);
      expect((await repository.findByName('@john@example.com'))[1]).toBe(
        account,
      );
      expect(eventPublisher.publishMany).toHaveBeenCalledWith([
        expect.objectContaining({ eventName: 'account.nickname.updated' }),
      ]);
    });

    it.each([
      {
        title: 'nickname length more than 256',
        nickname: 'a'.repeat(257),
      },
      {
        title: 'account not found',
        name: '@foo@example.com' as const,
        nickname: 'new nickname',
      },
    ])(
      'should be fail to update nickname when $title',
      async ({ name, nickname }) => {
        const updateRes = await editService.editNickname(
          principalOf(account),
          name ?? '@john@example.com',
          nickname,
        );
        expect(Result.isErr(updateRes)).toBe(true);
      },
    );
  });

  describe('passphrase', () => {
    it.each([
      {
        title: 'passphrase',
        passphrase: 'new-password',
      },
      {
        title: 'when passphrase length 8',
        passphrase: 'abcdefgh',
      },
      {
        title: 'when passphrase length 512',
        passphrase: 'ab'.repeat(256),
      },
    ])('should be success to update $title', async ({ passphrase }) => {
      //
      const updateRes = await editService.editPassphrase(
        principalOf(account),
        '@john@example.com',
        passphrase,
        current,
      );
      expect(Result.isOk(updateRes)).toBe(true);

      expect(
        await passwordEncoder.isMatchPassword(
          passphrase,
          account.getPassphraseHash() ?? '',
        ),
      ).toBe(true);
      expect((await repository.findByName('@john@example.com'))[1]).toBe(
        account,
      );
      // NOTE: passphrase changes intentionally do not emit a domain event
      expect(eventPublisher.publishMany).toHaveBeenCalledWith([]);
    });

    it.each([
      {
        title: 'shorter more than 8',
        passphrase: 'abcdefg',
      },
      {
        title: 'longer more than 512',
        passphrase: 'ab'.repeat(257),
      },
      {
        title: 'account not found',
        name: '@foo@example.com' as const,
        passphrase: 'new-password',
      },
    ])(
      'should be failed to update passphrase when $title',
      async ({ name, passphrase }) => {
        const updateRes = await editService.editPassphrase(
          principalOf(account),
          name ?? '@john@example.com',
          passphrase,
          current,
        );

        expect(Result.isErr(updateRes)).toBe(true);
      },
    );
  });

  describe('current passphrase', () => {
    it('revokes all sessions after the passphrase is changed', async () => {
      const result = await editService.editPassphrase(
        principalOf(account),
        '@john@example.com',
        'new-passphrase',
        current,
      );

      expect(Result.isOk(result)).toBe(true);
      expect(
        sessionService.forceRevokeAccountAllSessions,
      ).toHaveBeenCalledTimes(2);
      expect(sessionService.forceRevokeAccountAllSessions).toHaveBeenCalledWith(
        account.getID(),
      );
    });

    it('rejects a wrong current passphrase without changing anything', async () => {
      const before = account.getPassphraseHash();

      const result = await editService.editPassphrase(
        principalOf(account),
        '@john@example.com',
        'new-passphrase',
        'wrong-passphrase',
      );

      expect(Result.unwrapErr(result)).toBeInstanceOf(
        AccountAuthenticationFailedError,
      );
      expect(account.getPassphraseHash()).toBe(before);
      expect(
        sessionService.forceRevokeAccountAllSessions,
      ).not.toHaveBeenCalled();
    });
  });

  describe('email', () => {
    it.each([
      {
        title: 'email',
        email: 'pulsate@example.com',
      },
      {
        title: 'when shortest',
        email: 'a'.repeat(7),
      },
      {
        title: 'when email length 8',
        email: 'abcdefgh',
      },
      {
        title: 'when email length 319',
        email: 'a'.repeat(319),
      },
    ])('should be success to update $title', async ({ email }) => {
      //
      const updateRes = await editService.editEmail(
        principalOf(account),
        '@john@example.com',
        email,
      );
      expect(Result.isOk(updateRes)).toBe(true);

      expect(account.getMail()).toBe(email);
      expect((await repository.findByName('@john@example.com'))[1]).toBe(
        account,
      );
      expect(eventPublisher.publishMany).toHaveBeenCalledWith([
        expect.objectContaining({ eventName: 'account.email.updated' }),
      ]);
    });

    it.each([
      {
        title: 'account not found',
        name: '@foo@example.com' as const,
        email: 'pulsate@example.com',
      },
      {
        title: 'too long',
        email: 'a'.repeat(320),
      },
    ])(
      'should be fail to update email when $title',
      async ({ name, email }) => {
        const updateRes = await editService.editEmail(
          principalOf(account),
          name ?? '@john@example.com',
          email,
        );
        expect(Result.isErr(updateRes)).toBe(true);
      },
    );
  });

  it('rejects the mail address of a frozen account', async () => {
    await frozenAccountRepository.create(
      generateDummyFrozenAccount(
        generateDummyAccount({ mail: 'frozen@example.com' }),
      ),
    );
    const before = account.getMail();

    const res = await editService.editEmail(
      principalOf(account),
      '@john@example.com',
      'frozen@example.com',
    );

    expect(Result.unwrapErr(res)).toBeInstanceOf(
      AccountMailAddressAlreadyInUseError,
    );
    expect(account.getMail()).toBe(before);
  });

  describe('bio', () => {
    it.each([
      {
        bio: 'new bio',
      },
    ])('should be success to update bio', async ({ bio }) => {
      //
      const updateRes = await editService.editBio(
        principalOf(account),
        '@john@example.com',
        bio,
      );

      expect(Result.isOk(updateRes)).toBe(true);

      expect(account.getBio()).toBe(bio);
      expect((await repository.findByName('@john@example.com'))[1]).toBe(
        account,
      );
      expect(eventPublisher.publishMany).toHaveBeenCalledWith([
        expect.objectContaining({ eventName: 'account.bio.updated' }),
      ]);
    });

    it.each([
      {
        title: 'account not found',
        name: '@foo@example.com' as const,
        bio: 'new bio',
      },
    ])('should be fail to update bio when $title', async ({ name, bio }) => {
      const updateRes = await editService.editBio(
        principalOf(account),
        name ?? '@john@example.com',
        bio,
      );

      expect(Result.isErr(updateRes)).toBe(true);
    });
  });

  describe('access controll', async () => {
    const testNormalAccount = generateDummyAccount({
      name: '@alice@example.com',
    });
    const testFrozenAccount = generateDummyAccount({
      name: '@bob@example.com',
      frozen: 'frozen',
    });
    const testNotAcvivatedAccount = generateDummyAccount({
      name: '@carol@example.com',
      status: 'notActivated',
    });
    beforeEach(async () => {
      repository.create(testNormalAccount);
      repository.create(testFrozenAccount);
      repository.create(testNotAcvivatedAccount);
    });

    it("can't edit other account data", async () => {
      const nickname = await editService.editNickname(
        principalOf(testNormalAccount),
        account.getName(),
        'new nickname',
      );
      const passphrase = await editService.editPassphrase(
        principalOf(testNormalAccount),
        account.getName(),
        'new-password',
        current,
      );
      const email = await editService.editEmail(
        principalOf(testNormalAccount),
        account.getName(),
        'test@example.com',
      );
      const bio = await editService.editBio(
        principalOf(testNormalAccount),
        account.getName(),
        'new bio',
      );

      expect(nickname[1]).toBeInstanceOf(AccountInsufficientPermissionError);
      expect(passphrase[1]).toBeInstanceOf(AccountInsufficientPermissionError);

      expect(Result.isOk(email)).toBe(false);
      expect(email[1]).toBeInstanceOf(AccountInsufficientPermissionError);

      expect(Result.isOk(bio)).toBe(false);
      expect(bio[1]).toBeInstanceOf(AccountInsufficientPermissionError);
    });

    it("can't edit account data as an anonymous principal", async () => {
      const res = await editService.editBio(
        { kind: 'anonymous' },
        account.getName(),
        'new bio',
      );

      expect(Result.unwrapErr(res)).toBeInstanceOf(
        AccountInsufficientPermissionError,
      );
      expect(account.getBio()).not.toBe('new bio');
      expect(eventPublisher.publishMany).not.toHaveBeenCalled();
    });

    it("can't edit account data if actor frozen", async () => {
      const nickname = await editService.editNickname(
        principalOf(testFrozenAccount),
        testFrozenAccount.getName(),
        'new nickname',
      );
      const passphrase = await editService.editPassphrase(
        principalOf(testFrozenAccount),
        testFrozenAccount.getName(),
        'new-password',
        current,
      );
      const email = await editService.editEmail(
        principalOf(testFrozenAccount),
        testFrozenAccount.getName(),
        'test@example.com',
      );
      const bio = await editService.editBio(
        principalOf(testFrozenAccount),
        testFrozenAccount.getName(),
        'new bio',
      );

      expect(nickname[1]).toBeInstanceOf(AccountInsufficientPermissionError);
      expect(passphrase[1]).toBeInstanceOf(AccountInsufficientPermissionError);

      expect(Result.isOk(email)).toBe(false);
      expect(email[1]).toBeInstanceOf(AccountInsufficientPermissionError);

      expect(Result.isOk(bio)).toBe(false);
      expect(bio[1]).toBeInstanceOf(AccountInsufficientPermissionError);
    });

    it("can't edit account data if actor not activated", async () => {
      const nickname = await editService.editNickname(
        principalOf(testNotAcvivatedAccount),
        testNotAcvivatedAccount.getName(),
        'new nickname',
      );
      const passphrase = await editService.editPassphrase(
        principalOf(testNotAcvivatedAccount),
        testNotAcvivatedAccount.getName(),
        'new-password',
        current,
      );
      const email = await editService.editEmail(
        principalOf(testNotAcvivatedAccount),
        testNotAcvivatedAccount.getName(),
        'test@example.com',
      );
      const bio = await editService.editBio(
        principalOf(testNotAcvivatedAccount),
        testNotAcvivatedAccount.getName(),
        'new bio',
      );

      expect(nickname[1]).toBeInstanceOf(AccountInsufficientPermissionError);
      expect(passphrase[1]).toBeInstanceOf(AccountInsufficientPermissionError);

      expect(Result.isOk(email)).toBe(false);
      expect(email[1]).toBeInstanceOf(AccountInsufficientPermissionError);

      expect(Result.isOk(bio)).toBe(false);
      expect(bio[1]).toBeInstanceOf(AccountInsufficientPermissionError);
    });
  });
});
