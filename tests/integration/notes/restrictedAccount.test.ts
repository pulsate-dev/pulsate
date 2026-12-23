import { describe, expect, it } from 'vitest';

import {
  createAccount,
  createPrivilegedAccount,
  errorOf,
  request,
  summarize,
} from '../accounts/helpers.ts';

const body = {
  content: 'hello',
  visibility: 'PUBLIC',
  attachment_file_ids: [],
  contents_warning_comment: '',
};

const post = async (token: string) =>
  request('POST', '/v0/notes', { token, body });

const renote = async (token: string) => {
  const author = await createAccount('author');
  const res = await post(author.token);
  const { id } = (await res.json()) as { id: string };
  return request('POST', `/v0/notes/${id}/renote`, { token, body });
};

describe.each([
  ['a note', post],
  ['a renote', renote],
])('posting %s as PUBLIC', (_, act) => {
  it.each([
    ['freeze', 'NO_PERMISSION'],
    ['silence', 'YOU_ARE_SILENCED'],
  ])('is rejected after %s', async (kind, code) => {
    const admin = await createPrivilegedAccount('admin');
    const account = await createAccount('alice');
    await request('PUT', `/v0/accounts/alice/${kind}`, { token: admin.token });

    const res = await act(account.token);

    expect(await summarize(res)).toStrictEqual(errorOf(403, code));
  });
});
