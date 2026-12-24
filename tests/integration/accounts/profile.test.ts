import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it, vi } from 'vitest';
import { PrismaAccountRepository } from '../../../pkg/accounts/adaptor/repository/prisma/prisma.ts';
import { ValkeySessionRepository } from '../../../pkg/accounts/adaptor/repository/valkey/session.ts';
import { AccountInternalError } from '../../../pkg/accounts/model/errors.ts';
import { Argon2idPasswordEncoder } from '../../../pkg/internal/password/mod.ts';
import {
  createAccount,
  errorOf,
  getAccount,
  login,
  PASSPHRASE,
  request,
  summarize,
} from './helpers.ts';

const publicFields = [
  'id',
  'name',
  'nickname',
  'bio',
  'avatar',
  'header',
  'followed_count',
  'following_count',
  'note_count',
];

describe('GET /v0/accounts/:identifier (schema)', () => {
  it('returns only the public fields to an anonymous request', async () => {
    const account = await createAccount('alice');

    const body = await getAccount(account.id);

    expect(Object.keys(body).sort()).toStrictEqual([...publicFields].sort());
    expect(body).toMatchObject({
      followed_count: 0,
      following_count: 0,
      note_count: 0,
    });
  });

  it('returns empty strings for the avatar and header that are not set', async () => {
    const account = await createAccount('alice');

    expect(await getAccount(account.id)).toMatchObject({
      avatar: '',
      header: '',
    });
  });

  it('hides the privileged fields from another account', async () => {
    const account = await createAccount('alice');
    const other = await createAccount('bob');

    const body = await getAccount(account.id, other.token);

    expect(Object.keys(body).sort()).toStrictEqual([...publicFields].sort());
  });

  it('returns 404 for an unknown ID', async () => {
    const res = await request('GET', '/v0/accounts/100000000000000000');

    expect(await summarize(res)).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });
});

describe('PATCH /v0/accounts/:name', () => {
  const patch = async (
    name: string,
    token: string,
    body: Record<string, unknown>,
  ) => request('PATCH', `/v0/accounts/${name}`, { body, token });

  it('updates nickname and bio', async () => {
    const account = await createAccount('alice');

    const res = await patch('alice', account.token, {
      nickname: 'Alice',
      bio: 'hello',
    });

    const updated = { nickname: 'Alice', bio: 'hello' };
    expect(await summarize(res)).toStrictEqual({
      status: 200,
      body: {
        id: account.id,
        name: 'alice',
        email: account.email,
        ...updated,
      },
    });
    expect(await getAccount(account.id)).toMatchObject(updated);
  });

  it('returns 202 when the email is updated', async () => {
    const account = await createAccount('alice');

    const res = await patch('alice', account.token, {
      email: 'new@example.com',
      bio: '',
    });

    expect(res.status).toBe(202);
  });

  it('replaces the passphrase', async () => {
    const account = await createAccount('alice');

    const res = await patch('alice', account.token, {
      passphrase: 'New-Correct-Horse-Battery-9',
      current_passphrase: PASSPHRASE,
      bio: '',
    });

    expect(res.status).toBe(200);
    expect(
      (await login(account.email, 'New-Correct-Horse-Battery-9')).status,
    ).toBe(200);
    expect((await login(account.email)).status).toBe(400);
  });

  it('revokes the sessions when the passphrase is changed', async () => {
    const account = await createAccount('alice');
    const body = {
      passphrase: 'New-Correct-Horse-Battery-9',
      current_passphrase: PASSPHRASE,
      bio: '',
    };
    await patch('alice', account.token, body);

    const res = await patch('alice', account.token, { bio: '' });

    expect(await summarize(res)).toStrictEqual(errorOf(401, 'UNAUTHORIZED'));
  });

  it('rejects a login that read the old hash before the change', async () => {
    const account = await createAccount('alice');
    // The login has already read the old hash when it verifies the passphrase.
    vi.spyOn(
      Argon2idPasswordEncoder.prototype,
      'isMatchPassword',
    ).mockImplementationOnce(async () => {
      const res = await patch('alice', account.token, {
        passphrase: 'New-Correct-Horse-Battery-9',
        current_passphrase: PASSPHRASE,
        bio: '',
      });
      expect(res.status).toBe(200);
      return true;
    });

    const res = await login(account.email);

    expect(await summarize(res)).toStrictEqual(errorOf(400, 'FAILED_TO_LOGIN'));
  });

  it('revokes a session opened with the old passphrase while the change is being saved', async () => {
    const account = await createAccount('alice');
    const edit = PrismaAccountRepository.prototype.edit;
    let token = '';
    vi.spyOn(
      PrismaAccountRepository.prototype,
      'edit',
      // The bio is saved first, so the second call is the one that saves the passphrase.
    )
      .mockImplementationOnce(edit)
      .mockImplementationOnce(async function (
        this: PrismaAccountRepository,
        ...args
      ) {
        const res = await login(account.email);
        expect(res.status).toBe(200);
        token = ((await res.json()) as { authorization_token: string })
          .authorization_token;
        return edit.apply(this, args);
      });
    await patch('alice', account.token, {
      passphrase: 'New-Correct-Horse-Battery-9',
      current_passphrase: PASSPHRASE,
      bio: '',
    });

    const res = await patch('alice', token, { bio: '' });

    expect(await summarize(res)).toStrictEqual(errorOf(401, 'UNAUTHORIZED'));
  });

  it('keeps the passphrase when the sessions cannot be revoked', async () => {
    const account = await createAccount('alice');
    vi.spyOn(
      ValkeySessionRepository.prototype,
      'forceRevokeAccountAllSessions',
    ).mockResolvedValueOnce(
      Result.err(new AccountInternalError('store is down', { cause: null })),
    );

    const res = await patch('alice', account.token, {
      passphrase: 'New-Correct-Horse-Battery-9',
      current_passphrase: PASSPHRASE,
      bio: '',
    });

    expect(res.status).toBe(500);
    expect((await login(account.email)).status).toBe(200);
  });

  it('keeps the passphrase and the sessions when another field is rejected', async () => {
    const account = await createAccount('alice');
    const other = await createAccount('bob');

    const res = await patch('alice', account.token, {
      passphrase: 'New-Correct-Horse-Battery-9',
      current_passphrase: PASSPHRASE,
      email: other.email,
      bio: '',
    });

    expect(await summarize(res)).toStrictEqual(errorOf(409, 'EMAIL_IN_USE'));
    expect((await login(account.email)).status).toBe(200);
    expect((await patch('alice', account.token, { bio: '' })).status).toBe(200);
  });

  it.each([
    ['without the current passphrase', {}],
    ['with a wrong current passphrase', { current_passphrase: 'wrong-one' }],
  ])('rejects a passphrase change %s', async (_, current) => {
    const account = await createAccount('alice');

    const res = await patch('alice', account.token, {
      ...current,
      passphrase: 'New-Correct-Horse-Battery-9',
      nickname: 'changed',
      bio: '',
    });

    expect(await summarize(res)).toStrictEqual(errorOf(400, 'FAILED_TO_LOGIN'));
    expect((await login(account.email)).status).toBe(200);
    expect(await getAccount(account.id)).toMatchObject({ nickname: '' });
  });

  it.each([
    ['a space', 'pass word-1234', 'INVALID_SEQUENCE'],
    ['a null character', 'pass\u0000word-1234', 'INVALID_SEQUENCE'],
    ['fewer than 8 code points', '😀😀😀😀😀😀😀', 'VULNERABLE_PASSPHRASE'],
    ['a single repeated character', 'aaaaaaaaaaaa', 'VULNERABLE_PASSPHRASE'],
  ])('rejects a passphrase with %s', async (_, passphrase, code) => {
    const account = await createAccount('alice');

    const res = await patch('alice', account.token, {
      passphrase,
      current_passphrase: PASSPHRASE,
      bio: '',
    });

    expect(await summarize(res)).toStrictEqual(errorOf(400, code));
    expect((await login(account.email)).status).toBe(200);
  });

  it('returns 404 for an unknown account', async () => {
    const account = await createAccount('alice');

    const res = await patch('nobody', account.token, { bio: '' });

    expect(await summarize(res)).toStrictEqual(
      errorOf(404, 'ACCOUNT_NOT_FOUND'),
    );
  });

  it('does not update another account', async () => {
    const account = await createAccount('alice');
    const other = await createAccount('bob');

    const res = await patch('alice', other.token, {
      nickname: 'Mallory',
      bio: 'hijacked',
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await getAccount(account.id)).toMatchObject({
      nickname: '',
      bio: '',
    });
  });
});
