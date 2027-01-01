import { describe, expect, it } from 'vitest';
import {
  createAccount,
  createPrivilegedAccount,
  errorOf,
  request,
  summarize,
} from '../accounts/helpers.ts';

describe('POST /v0/notes', () => {
  it('is rejected after freeze', async () => {
    const admin = await createPrivilegedAccount('admin');
    const account = await createAccount('alice');
    await request('PUT', '/v0/accounts/alice/freeze', { token: admin.token });

    const res = await request('POST', '/v0/notes', {
      token: account.token,
      body: {
        content: 'hello',
        visibility: 'PUBLIC',
        attachment_file_ids: [],
        contents_warning_comment: '',
      },
    });

    expect(await summarize(res)).toStrictEqual(errorOf(403, 'NO_PERMISSION'));
  });
});
