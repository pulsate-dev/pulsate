import { describe, expect, it } from 'vitest';

import {
  createAccount,
  createMedium,
  errorOf,
  request,
  summarize,
} from '../accounts/helpers.ts';

const postWith = async (token: string, mediumID: string) =>
  request('POST', '/v0/notes', {
    token,
    body: {
      content: 'hello',
      visibility: 'PUBLIC',
      attachment_file_ids: [mediumID],
      contents_warning_comment: '',
    },
  });

describe('POST /v0/notes with attachments', () => {
  it('accepts a medium of the author', async () => {
    const author = await createAccount('author');
    const medium = await createMedium(author.id);

    expect((await postWith(author.token, medium.id)).status).toBe(200);
  });

  it('rejects a medium of another account', async () => {
    const author = await createAccount('author');
    const other = await createAccount('other');
    const medium = await createMedium(other.id);

    const res = await postWith(author.token, medium.id);

    expect(await summarize(res)).toStrictEqual(
      errorOf(404, 'ATTACHMENT_NOT_FOUND'),
    );
  });
});
