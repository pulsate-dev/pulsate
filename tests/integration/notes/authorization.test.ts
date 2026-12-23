import { describe, expect, it } from 'vitest';

import {
  createAccount,
  createPrivilegedAccount,
  errorOf,
  request,
  summarize,
} from '../accounts/helpers.ts';

const postNote = async (token: string, visibility: string) => {
  const res = await request('POST', '/v0/notes', {
    token,
    body: {
      content: 'secret',
      visibility,
      attachment_file_ids: [],
      contents_warning_comment: '',
    },
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { id: string }).id;
};

const react = async (noteID: string, token: string) =>
  request('POST', `/v0/notes/${noteID}/reaction`, {
    token,
    body: { emoji: '👍' },
  });

const bookmark = async (noteID: string, token: string) =>
  request('POST', `/v0/notes/${noteID}/bookmark`, { token });

describe('followers only note of others', () => {
  it.each([
    ['a reaction', react],
    ['a bookmark', bookmark],
  ])('rejects %s from a non follower', async (_, act) => {
    const author = await createAccount('author');
    const other = await createAccount('other');
    const noteID = await postNote(author.token, 'FOLLOWERS');

    const res = await act(noteID, other.token);

    expect(await summarize(res)).toStrictEqual(errorOf(404, 'NOTE_NOT_FOUND'));
  });

  it('is removed from the bookmark timeline after unfollowing', async () => {
    const author = await createAccount('author');
    const other = await createAccount('other');
    await request('POST', '/v0/accounts/author/follow', { token: other.token });
    const noteID = await postNote(author.token, 'FOLLOWERS');
    expect((await bookmark(noteID, other.token)).status).toBe(200);
    await request('DELETE', '/v0/accounts/author/follow', {
      token: other.token,
    });

    const res = await request('GET', '/v0/timeline/bookmarks', {
      token: other.token,
    });

    expect(await summarize(res)).toStrictEqual({ status: 200, body: [] });
  });

  it('does not block paging to older bookmarks', async () => {
    const author = await createAccount('author');
    const other = await createAccount('other');
    await request('POST', '/v0/accounts/author/follow', { token: other.token });
    const readableID = await postNote(author.token, 'PUBLIC');
    await bookmark(readableID, other.token);
    // One full page of bookmarks that become unreadable.
    for (let i = 0; i < 20; i++) {
      await bookmark(await postNote(author.token, 'FOLLOWERS'), other.token);
    }
    await request('DELETE', '/v0/accounts/author/follow', {
      token: other.token,
    });

    const res = await request('GET', '/v0/timeline/bookmarks', {
      token: other.token,
    });

    expect(await summarize(res)).toMatchObject({
      status: 200,
      body: [{ id: readableID }],
    });
  });
});

describe('public note of a frozen author', () => {
  it('is removed from the bookmark timeline', async () => {
    const admin = await createPrivilegedAccount('admin');
    const author = await createAccount('author');
    const other = await createAccount('other');
    const noteID = await postNote(author.token, 'PUBLIC');
    expect((await bookmark(noteID, other.token)).status).toBe(200);
    await request('PUT', '/v0/accounts/author/freeze', { token: admin.token });

    const res = await request('GET', '/v0/timeline/bookmarks', {
      token: other.token,
    });

    expect(await summarize(res)).toStrictEqual({ status: 200, body: [] });
  });
});
