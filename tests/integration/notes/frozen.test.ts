import { describe, expect, it } from 'vitest';

import {
  createAccount,
  createPrivilegedAccount,
  errorOf,
  request,
  summarize,
} from '../accounts/helpers.ts';

describe('POST /v0/notes by a frozen account', () => {
  it('is rejected', async () => {
    const admin = await createPrivilegedAccount('admin');
    const author = await createAccount('author');
    await request('PUT', '/v0/accounts/author/freeze', { token: admin.token });

    const res = await request('POST', '/v0/notes', {
      token: author.token,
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
