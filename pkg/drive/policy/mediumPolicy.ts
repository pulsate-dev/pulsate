import { Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../accounts/model/account.ts';
import { type Policy, PolicyAction } from '../../internal/policy/policy.ts';
import type { Principal } from '../../internal/policy/principal.ts';
import { DriveInsufficientPermissionError } from '../model/errors.ts';

export class MediumAction extends PolicyAction<'Drive'> {
  static readonly read = new MediumAction('Medium', 'read');
  static readonly upload = new MediumAction('Medium', 'upload');

  private constructor(modelName: string, actionName: string) {
    super('Drive', modelName, actionName);
  }
}

/** The resource is the owner of the media. */
export const MediumPolicy: Policy<
  Principal<AccountID>,
  MediumAction,
  AccountID,
  void,
  DriveInsufficientPermissionError
> = {
  authorize: (principal, action, resource) => {
    if (principal.kind === 'account' && principal.accountId === resource) {
      return Result.ok(undefined);
    }
    return Result.err(
      new DriveInsufficientPermissionError(
        'Only the owner can access the media',
        { cause: { action: action.toString(), resource } },
      ),
    );
  },
};
