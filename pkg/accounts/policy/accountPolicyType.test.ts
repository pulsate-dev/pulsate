import { expectTypeOf, it } from 'vitest';

import type { PolicyAction } from '../../internal/policy/policy.ts';
import type { AccountAction } from './accountPolicy.ts';
import type { SessionAction } from './sessionPolicy.ts';

it('rejects actions from other policies', () => {
  expectTypeOf<PolicyAction<'Accounts'>>().not.toExtend<AccountAction>();
  expectTypeOf<SessionAction>().not.toExtend<AccountAction>();
});
