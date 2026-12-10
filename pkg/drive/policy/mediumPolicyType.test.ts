import { expectTypeOf, it } from 'vitest';

import type { PolicyAction } from '../../internal/policy/policy.ts';
import type { MediumAction } from './mediumPolicy.ts';

it('rejects actions from other policies', () => {
  expectTypeOf<PolicyAction<'Notes'>>().not.toExtend<MediumAction>();
});
