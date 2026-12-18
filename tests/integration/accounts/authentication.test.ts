import { describe, expect, it } from 'vitest';

import { createAccount, errorOf, request, summarize } from './helpers.ts';

describe('endpoints requiring authentication', () => {
  // The schema documents no status for these, so either 401 or 403 is accepted.
  it.each([
    ['PATCH', '/v0/accounts/alice', { bio: 'x' }],
    ['PUT', '/v0/accounts/alice/freeze', undefined],
    ['DELETE', '/v0/accounts/alice/freeze', undefined],
    ['PUT', '/v0/accounts/alice/silence', {}],
    ['DELETE', '/v0/accounts/alice/silence', {}],
    ['POST', '/v0/accounts/alice/follow', {}],
    ['DELETE', '/v0/accounts/alice/follow', {}],
    ['POST', '/v0/accounts/alice/avatar', { medium_id: '1' }],
    ['DELETE', '/v0/accounts/alice/avatar', undefined],
    ['POST', '/v0/accounts/alice/header', { medium_id: '1' }],
    ['DELETE', '/v0/accounts/alice/header', undefined],
    ['GET', '/v0/accounts/1/relationships', undefined],
  ])('%s %s rejects a request without a token', async (method, path, body) => {
    await createAccount('alice');

    const res = await request(method, path, { body });

    expect([401, 403]).toContain(res.status);
  });

  it.each(['/v0/sessions', '/v0/sessions/1'])(
    'DELETE %s returns 401 without a token',
    async (path) => {
      expect(await summarize(await request('DELETE', path))).toStrictEqual(
        errorOf(401, 'UNAUTHORIZED'),
      );
    },
  );
});
