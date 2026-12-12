import { Ether, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import {
  type AccountModuleFacade,
  accountModuleFacadeSymbol,
} from '../../intermodule/account.ts';
import type { Note } from '../../notes/model/note.ts';

export interface NoteVisibilityCheckArgs {
  // account id of the user who is trying to see the note
  accountID: AccountID;
  note: Note;
}

export interface NoteVisibilityFilterArgs {
  // account id of the user who is trying to see the notes
  accountID: AccountID;
  notes: readonly Note[];
}

export class NoteVisibilityService {
  readonly #accountModule: AccountModuleFacade;
  constructor(accountModule: AccountModuleFacade) {
    this.#accountModule = accountModule;
  }

  /**
   * Returns the notes visible to the account, keeping their order.
   * Followers are fetched only once per author.
   */
  public async handle(args: NoteVisibilityFilterArgs): Promise<Note[]> {
    const followersOnlyAuthorIDs = new Set(
      args.notes
        .filter(
          (note) =>
            note.getVisibility() === 'FOLLOWERS' &&
            note.getAuthorID() !== args.accountID,
        )
        .map((note) => note.getAuthorID()),
    );
    const followingAuthorIDs = new Set<AccountID>();
    await Promise.all(
      [...followersOnlyAuthorIDs].map(async (authorID) => {
        const followers = await this.#accountModule.fetchFollowers(authorID);
        if (Result.isErr(followers)) {
          return;
        }
        if (followers[1].some((v) => v.id === args.accountID)) {
          followingAuthorIDs.add(authorID);
        }
      }),
    );

    return args.notes.filter(
      (note) =>
        note.getAuthorID() === args.accountID ||
        note.getVisibility() === 'PUBLIC' ||
        note.getVisibility() === 'HOME' ||
        (note.getVisibility() === 'FOLLOWERS' &&
          followingAuthorIDs.has(note.getAuthorID())),
    );
  }

  public async isVisibleNoteInList(
    args: NoteVisibilityCheckArgs,
  ): Promise<boolean> {
    return args.note.getVisibility() !== 'FOLLOWERS';
  }
}
export const noteVisibilitySymbol =
  Ether.newEtherSymbol<NoteVisibilityService>();
export const noteVisibility = Ether.newEther(
  noteVisibilitySymbol,
  ({ accountModule }) => new NoteVisibilityService(accountModule),
  {
    accountModule: accountModuleFacadeSymbol,
  },
);
