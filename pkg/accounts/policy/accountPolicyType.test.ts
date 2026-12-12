import { expectTypeOf, it } from 'vitest';

import type { PolicyAction } from '../../internal/policy/policy.ts';
import type { AccountModerationAction } from './accountModerationPolicy.ts';
import type { AccountAction } from './accountPolicy.ts';
import type { AvatarAction } from './avatarPolicy.ts';
import type { FollowAction } from './followPolicy.ts';
import type { HeaderAction } from './headerPolicy.ts';
import type { RelationshipAction } from './relationshipPolicy.ts';
import type { SessionAction } from './sessionPolicy.ts';

it('rejects actions from other policies', () => {
  expectTypeOf<PolicyAction<'Accounts'>>().not.toExtend<AccountAction>();
  expectTypeOf<SessionAction>().not.toExtend<AccountAction>();
  expectTypeOf<AccountAction>().not.toExtend<AccountModerationAction>();
  expectTypeOf<AccountModerationAction>().not.toExtend<AccountAction>();
  expectTypeOf<AvatarAction>().not.toExtend<HeaderAction>();
  expectTypeOf<HeaderAction>().not.toExtend<AvatarAction>();
  expectTypeOf<FollowAction>().not.toExtend<RelationshipAction>();
  expectTypeOf<RelationshipAction>().not.toExtend<FollowAction>();
});
