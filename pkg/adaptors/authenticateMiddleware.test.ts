import { Result } from '@mikuroxina/mini-fn';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AccountInternalError } from '../accounts/model/errors.ts';
import { AccountSessionInvalidError } from '../accounts/model/session.errors.ts';

const sessionService = vi.hoisted(() => ({ verify: vi.fn() }));
vi.mock('../accounts/deps.ts', () => ({
  sessionService,
  authenticationTokenService: Promise.resolve({
    verify: async () => Result.ok(undefined),
  }),
}));

const { AuthenticateMiddlewareService } = await import(
  './authenticateMiddleware.ts'
);

const bearer = (payload: Record<string, unknown>) =>
  `Bearer header.${Buffer.from(JSON.stringify(payload)).toString('base64')}.signature`;
const headers = {
  Authorization: bearer({ sub: '1', accountName: 'test', sid: '2' }),
};

const appWith = (forceAuthorized: boolean) => {
  const app = new Hono();
  app.use('*', new AuthenticateMiddlewareService().handle({ forceAuthorized }));
  app.get('/', (c) => c.text('ok'));
  return app;
};

describe('AuthenticateMiddlewareService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionService.verify.mockResolvedValue(Result.ok(undefined));
  });

  it.each([true, false])(
    'passes a request with an active session (forceAuthorized: %s)',
    async (forceAuthorized) => {
      const res = await appWith(forceAuthorized).request('/', { headers });

      expect(res.status).toBe(200);
      expect(sessionService.verify).toHaveBeenCalledExactlyOnceWith('1', '2');
    },
  );

  it.each([true, false])(
    'returns 401 for an inactive session (forceAuthorized: %s)',
    async (forceAuthorized) => {
      sessionService.verify.mockResolvedValue(
        Result.err(new AccountSessionInvalidError('Session is not active')),
      );

      const res = await appWith(forceAuthorized).request('/', { headers });

      expect(res.status).toBe(401);
    },
  );

  it.each([true, false])(
    'returns 503 when the session store fails (forceAuthorized: %s)',
    async (forceAuthorized) => {
      sessionService.verify.mockResolvedValue(
        Result.err(new AccountInternalError('down', { cause: null })),
      );

      const res = await appWith(forceAuthorized).request('/', { headers });

      expect(res.status).toBe(503);
    },
  );

  it('does not check the session of an anonymous request', async () => {
    const res = await appWith(false).request('/');

    expect(res.status).toBe(200);
    expect(sessionService.verify).not.toHaveBeenCalled();
  });
});
