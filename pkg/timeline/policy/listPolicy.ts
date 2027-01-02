import { Option, Result } from '@mikuroxina/mini-fn';
import type { AccountID } from '../../accounts/model/account.ts';
import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import {
  ListNotFoundError,
  TimelineInsufficientPermissionError,
} from '../model/errors.ts';
import type { List } from '../model/list.ts';

export class ListAction extends PolicyAction<'List'> {
  static readonly read = new ListAction('List', 'read');
  static readonly create = new ListAction('List', 'create');
  static readonly edit = new ListAction('List', 'edit');
  static readonly delete = new ListAction('List', 'delete');
  static readonly appendMember = new ListAction('List', 'appendMember');
  static readonly removeMember = new ListAction('List', 'removeMember');

  private constructor(modelName: string, actionName: string) {
    super('List', modelName, actionName);
  }
}

/**
 * The server-side state of the account behind a principal.
 * Models of other modules are not embedded so that the policy depends only on IDs and flags.
 */
export type ListActorState = Readonly<{
  id: AccountID;
  isFrozen: boolean;
  isActivated: boolean;
}>;

export type ListContext = {
  /** Required by every action except `read`. */
  actor: Option.Option<ListActorState>;
};

const isOwner = (principal: Principal<AccountID>, list: List): boolean =>
  principal.kind === 'account' && principal.accountId === list.getOwnerId();

export const ListPolicy: Policy<
  Principal<AccountID>,
  ListAction,
  List,
  void,
  ListNotFoundError | TimelineInsufficientPermissionError,
  ListContext
> = {
  authorize: (principal, action, list, context) => {
    const cause = { action: action.toString(), listID: list.getId() };
    const deny = (message: string) =>
      Result.err(new TimelineInsufficientPermissionError(message, { cause }));

    // NOTE: Denials for private lists are indistinguishable from missing lists so as not to reveal their existence.
    if (!list.isPublic() && !isOwner(principal, list)) {
      return Result.err(new ListNotFoundError('List not found', { cause }));
    }
    if (action.equals(ListAction.read)) {
      return Result.ok(undefined);
    }

    if (!isOwner(principal, list)) {
      return deny('Only the owner can change the list');
    }
    const actor = Option.unwrapOr<ListActorState | null>(null)(context.actor);
    if (actor === null) {
      return deny('Actor state is required to perform this action');
    }
    // NOTE: A mismatch means the service loaded the wrong account as the actor, so its state must not be trusted.
    if (actor.id !== list.getOwnerId()) {
      return deny('Principal does not match the actor');
    }
    if (actor.isFrozen || !actor.isActivated) {
      return deny('Frozen or not activated account cannot perform this action');
    }

    return Result.ok(undefined);
  },
};
