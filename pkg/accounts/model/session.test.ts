import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import { generateDummyID } from '../../internal/id/dummy.ts';
import type { Account } from './account.ts';
import { Session } from './session.ts';

const now = new Date('2026-01-01T00:00:00Z');
const expiresAt = new Date('2026-01-31T00:00:00Z');
const accountID = generateDummyID<Account>();
const sessionID = generateDummyID<Session>();

describe('Session', () => {
  it('keeps the account, session ID and absolute expiration', () => {
    const session = Result.unwrap(
      Session.new(sessionID, accountID, expiresAt, now),
    );

    expect(session.getID()).toBe(sessionID);
    expect(session.getAccountID()).toBe(accountID);
    expect(session.getExpiresAt()).toEqual(expiresAt);
  });

  it.each([now, new Date(now.getTime() - 1), new Date(Number.NaN)])(
    'rejects non-future or invalid expiration: %s',
    (expiration) => {
      expect(
        Result.isErr(Session.new(sessionID, accountID, expiration, now)),
      ).toBe(true);
    },
  );

  it('rejects an invalid reference time', () => {
    expect(
      Result.isErr(
        Session.new(sessionID, accountID, expiresAt, new Date(Number.NaN)),
      ),
    ).toBe(true);
  });

  it('does not expose mutable dates', () => {
    const expiration = new Date(expiresAt);
    const session = Result.unwrap(
      Session.new(sessionID, accountID, expiration, now),
    );

    expiration.setTime(0);
    session.getExpiresAt().setTime(0);

    expect(session.getExpiresAt()).toEqual(expiresAt);
    expect(session.isExpired(expiresAt)).toBe(true);
    expect(session.isExpired(now)).toBe(false);
  });
});
