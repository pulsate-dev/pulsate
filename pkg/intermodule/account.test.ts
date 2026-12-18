import { Result } from '@mikuroxina/mini-fn';
import { describe, expect, it } from 'vitest';

import {
  dummyNormalAccount1,
  dummyNormalAccount2,
  dummyNormalAccount3,
} from '../accounts/testData/testData.ts';
import { dummyAccountModuleFacade } from './testData/account.ts';

describe('AccountModuleFacade.isFollowing', () => {
  it('returns true when the account follows the target', async () => {
    const res = await dummyAccountModuleFacade.isFollowing(
      dummyNormalAccount3.getID(),
      dummyNormalAccount1.getID(),
    );

    expect(Result.unwrap(res)).toBe(true);
  });

  it('returns false when only the target follows the account', async () => {
    const res = await dummyAccountModuleFacade.isFollowing(
      dummyNormalAccount1.getID(),
      dummyNormalAccount3.getID(),
    );

    expect(Result.unwrap(res)).toBe(false);
  });

  it('returns false when neither follows the other', async () => {
    const res = await dummyAccountModuleFacade.isFollowing(
      dummyNormalAccount2.getID(),
      dummyNormalAccount3.getID(),
    );

    expect(Result.unwrap(res)).toBe(false);
  });
});
