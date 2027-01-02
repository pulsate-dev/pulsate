import { Ether, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import {
  type Account,
  type AccountModuleFacade,
  accountModuleFacadeSymbol,
  type PartialAccount,
} from '../../intermodule/account.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import type { Note } from '../../notes/model/note.ts';
import {
  requiresFollowRelation,
  TimelineNoteAction,
  TimelineNotePolicy,
} from '../policy/timelineNotePolicy.ts';

export interface NoteVisibilityCheckArgs {
  // account id of the user who is trying to see the note
  accountID: AccountID;
  note: Note;
}

export interface NoteVisibilityFilterArgs {
  principal: Principal<AccountID>;
  notes: readonly Note[];
}

export class NoteVisibilityService {
  readonly #accountModule: AccountModuleFacade;
  constructor(accountModule: AccountModuleFacade) {
    this.#accountModule = accountModule;
  }

  /**
   * Returns the notes visible to the principal, keeping their order.
   * Followers are fetched only once per author.
   */
  public async handle({
    principal,
    notes,
  }: NoteVisibilityFilterArgs): Promise<Note[]> {
    const authorIDs = [
      ...new Set(
        notes
          .filter((note) => requiresFollowRelation(principal, note))
          .map((note) => note.getAuthorID()),
      ),
    ];
    const followers = Result.unwrapOr([] as PartialAccount[][])(
      Result.collect(
        await Promise.all(
          authorIDs.map((authorID) =>
            this.#accountModule.fetchFollowers(authorID),
          ),
        ),
      ),
    );
    const followingAuthorIDs = new Set(
      authorIDs.filter((_, i) =>
        followers[i]?.some(
          (v) => principal.kind === 'account' && v.id === principal.accountId,
        ),
      ),
    );

    return notes.filter((note) =>
      Result.isOk(
        TimelineNotePolicy.authorize(principal, TimelineNoteAction.read, note, {
          isFollowingAuthor: followingAuthorIDs.has(note.getAuthorID()),
        }),
      ),
    );
  }

  /**
   * Notes of frozen authors are not readable (see NotePolicy), regardless of their visibility.
   */
  public async excludeFrozenAuthors(
    notes: readonly Note[],
  ): Promise<Result.Result<Error, Note[]>> {
    const authorIDs = [...new Set(notes.map((note) => note.getAuthorID()))];
    const authors = await this.#accountModule.fetchAccounts(authorIDs);

    return Result.map((accounts: Account[]) => {
      const readableAuthorIDs = new Set(
        accounts.filter((v) => !v.isFrozen()).map((v) => v.getID()),
      );
      return notes.filter((note) => readableAuthorIDs.has(note.getAuthorID()));
    })(authors);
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
