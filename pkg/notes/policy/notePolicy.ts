import { Option, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import { NoteNotFoundError } from '../model/errors.ts';
import type { Note, NoteID } from '../model/note.ts';

export class NoteAction extends PolicyAction<'Notes'> {
  static readonly read = new NoteAction('Note', 'read');

  private constructor(modelName: string, actionName: string) {
    super('Notes', modelName, actionName);
  }
}

/**
 * Required by fetches of protected note data so that a missing NotePolicy.authorize call,
 * or reusing a scope for another note, is caught at compile time.
 * The class itself is not exported so that only NotePolicy can create it.
 * It is not a runtime security boundary and does not reflect state changes after authorization.
 */
class Scope {
  readonly #noteID: NoteID;
  readonly #principal: Principal<AccountID>;

  private constructor(noteID: NoteID, principal: Principal<AccountID>) {
    this.#noteID = noteID;
    this.#principal = principal;
  }

  static new(noteID: NoteID, principal: Principal<AccountID>): Scope {
    return new Scope(noteID, principal);
  }

  getNoteID(): NoteID {
    return this.#noteID;
  }

  getPrincipal(): Principal<AccountID> {
    return this.#principal;
  }
}

export type NoteReadScope = Scope;

/**
 * Models of other modules are not embedded so that the policy depends only on IDs and flags.
 */
export type NoteReadContext = {
  isAuthorFrozen: boolean;
  /** Whether the principal has an active follow to the note author. */
  isFollowingAuthor: boolean;
};

const isAuthor = (principal: Principal<AccountID>, note: Note): boolean =>
  principal.kind === 'account' && principal.accountId === note.getAuthorID();

const canView = (
  principal: Principal<AccountID>,
  note: Note,
  context: NoteReadContext,
): boolean => {
  switch (note.getVisibility()) {
    case 'PUBLIC':
      return true;
    case 'HOME':
      return true;
    case 'FOLLOWERS':
      return isAuthor(principal, note) || context.isFollowingAuthor;
    case 'DIRECT':
      // NOTE: Direct notes are served by DirectNote, so a regular note with DIRECT is never readable here, even by its author.
      return false;
  }
};

export const NotePolicy: Policy<
  Principal<AccountID>,
  NoteAction,
  Note,
  NoteReadScope,
  NoteNotFoundError,
  NoteReadContext
> = {
  authorize: (principal, action, note, context) => {
    // NOTE: Denials are indistinguishable from missing notes so as not to reveal their existence.
    const notFound = Result.err(
      new NoteNotFoundError('Note not found', {
        cause: { noteID: note.getID(), action: action.toString() },
      }),
    );

    if (!action.equals(NoteAction.read)) {
      return notFound;
    }
    if (Option.isSome(note.getDeletedAt())) {
      return notFound;
    }
    if (context.isAuthorFrozen) {
      return notFound;
    }
    if (!canView(principal, note, context)) {
      return notFound;
    }

    return Result.ok(Scope.new(note.getID(), principal));
  },
};

/**
 * The follow relationship that the read decision depends on, as `fromID` follows `targetID`.
 * Returns none when the policy ignores follows, so callers can skip fetching them.
 */
export const requiredFollowRelation = (
  principal: Principal<AccountID>,
  note: Note,
): Option.Option<{ fromID: AccountID; targetID: AccountID }> => {
  if (principal.kind === 'anonymous') {
    return Option.none();
  }
  if (note.getVisibility() !== 'FOLLOWERS' || isAuthor(principal, note)) {
    return Option.none();
  }
  return Option.some({
    fromID: principal.accountId,
    targetID: note.getAuthorID(),
  });
};
