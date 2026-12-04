import { Result } from '@mikuroxina/mini-fn';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { generateDummyID } from '../../internal/id/dummy.ts';
import type { Account } from '../model/account.ts';
import { AccountInternalError } from '../model/errors.ts';
import { AccountSessionInvalidError } from '../model/session.errors.ts';
import type { Session } from '../model/session.ts';

const controller = vi.hoisted(() => ({
  revokeSession: vi.fn(),
  revokeAllSessions: vi.fn(),
}));
const sessionService = vi.hoisted(() => ({ verify: vi.fn() }));
vi.mock('../deps.ts', () => ({
  controller,
  sessionService,
  authenticationTokenService: Promise.resolve({
    verify: async () => Result.ok(undefined),
  }),
}));

const { sessionHandlers } = await import('./session.ts');

const accountID = generateDummyID<Account>();
const currentSessionID = generateDummyID<Session>();
const targetSessionID = generateDummyID<Session>();

const bearer = (payload: Record<string, unknown>) =>
  `Bearer header.${Buffer.from(JSON.stringify(payload)).toString('base64')}.signature`;
const authorizedHeaders = {
  Authorization: bearer({
    sub: accountID,
    accountName: 'test',
    sid: currentSessionID,
  }),
};

describe('session handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionService.verify.mockResolvedValue(Result.ok(undefined));
    controller.revokeSession.mockResolvedValue(Result.ok(undefined));
    controller.revokeAllSessions.mockResolvedValue(Result.ok(undefined));
  });

  describe('DELETE /v0/accounts/me/sessions/{sid}', () => {
    const path = `/v0/accounts/me/sessions/${targetSessionID}`;

    it('revokes the target session of the authenticated account', async () => {
      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: authorizedHeaders,
      });

      expect(res.status).toBe(204);
      expect(controller.revokeSession).toHaveBeenCalledExactlyOnceWith(
        accountID,
        currentSessionID,
        targetSessionID,
      );
    });

    it('returns 401 without an Authorization header', async () => {
      const res = await sessionHandlers.request(path, { method: 'DELETE' });

      expect(res.status).toBe(401);
      expect(controller.revokeSession).not.toHaveBeenCalled();
    });

    it('returns 401 when the token has no sid', async () => {
      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: {
          Authorization: bearer({ sub: accountID, accountName: 'test' }),
        },
      });

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'UNAUTHORIZED' });
      expect(controller.revokeSession).not.toHaveBeenCalled();
    });

    it('returns 401 when the session of the token is not active', async () => {
      sessionService.verify.mockResolvedValue(
        Result.err(new AccountSessionInvalidError('Session is not active')),
      );

      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: authorizedHeaders,
      });

      expect(res.status).toBe(401);
      expect(sessionService.verify).toHaveBeenCalledExactlyOnceWith(
        accountID,
        currentSessionID,
      );
      expect(controller.revokeSession).not.toHaveBeenCalled();
    });

    it('returns 503 when the session store is unavailable', async () => {
      sessionService.verify.mockResolvedValue(
        Result.err(new AccountInternalError('down', { cause: null })),
      );

      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: authorizedHeaders,
      });

      expect(res.status).toBe(503);
      expect(controller.revokeSession).not.toHaveBeenCalled();
    });

    it('returns 400 for a malformed session ID', async () => {
      const res = await sessionHandlers.request(
        '/v0/accounts/me/sessions/not-a-number',
        { method: 'DELETE', headers: authorizedHeaders },
      );

      expect(res.status).toBe(400);
      expect(controller.revokeSession).not.toHaveBeenCalled();
    });

    it('returns 401 when the current session is no longer active', async () => {
      controller.revokeSession.mockResolvedValue(
        Result.err(new AccountSessionInvalidError('Session is not active')),
      );

      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: authorizedHeaders,
      });

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'UNAUTHORIZED' });
    });

    it('returns 500 on store failures', async () => {
      controller.revokeSession.mockResolvedValue(
        Result.err(new AccountInternalError('failure', { cause: null })),
      );

      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: authorizedHeaders,
      });

      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'INTERNAL_ERROR' });
    });
  });

  describe('DELETE /v0/accounts/me/sessions', () => {
    const path = '/v0/accounts/me/sessions';

    it('revokes all sessions including the current one', async () => {
      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: authorizedHeaders,
      });

      expect(res.status).toBe(204);
      expect(controller.revokeAllSessions).toHaveBeenCalledExactlyOnceWith(
        accountID,
        currentSessionID,
      );
    });

    it('returns 401 when the token has no sid', async () => {
      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: {
          Authorization: bearer({ sub: accountID, accountName: 'test' }),
        },
      });

      expect(res.status).toBe(401);
      expect(controller.revokeAllSessions).not.toHaveBeenCalled();
    });

    it('returns 401 when the current session is no longer active', async () => {
      controller.revokeAllSessions.mockResolvedValue(
        Result.err(new AccountSessionInvalidError('Session is not active')),
      );

      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: authorizedHeaders,
      });

      expect(res.status).toBe(401);
    });

    it('returns 500 on store failures', async () => {
      controller.revokeAllSessions.mockResolvedValue(
        Result.err(new AccountInternalError('failure', { cause: null })),
      );

      const res = await sessionHandlers.request(path, {
        method: 'DELETE',
        headers: authorizedHeaders,
      });

      expect(res.status).toBe(500);
    });
  });
});
