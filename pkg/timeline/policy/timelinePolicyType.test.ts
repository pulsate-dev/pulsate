import { expectTypeOf, it } from 'vitest';
import type { PolicyAction } from '../../internal/policy/policy.ts';
import type { ListAction } from './listPolicy.ts';
import type { TimelineNoteAction } from './timelineNotePolicy.ts';
import type { TimelineAction } from './timelinePolicy.ts';

it('rejects actions from other policies', () => {
  expectTypeOf<PolicyAction<'Notes'>>().not.toExtend<ListAction>();
  expectTypeOf<PolicyAction<'Notes'>>().not.toExtend<TimelineAction>();
  expectTypeOf<PolicyAction<'Notes'>>().not.toExtend<TimelineNoteAction>();
});

it('distinguishes actions of the policies in this module', () => {
  expectTypeOf<ListAction>().not.toExtend<PolicyAction<'Timeline'>>();
  expectTypeOf<TimelineAction>().not.toExtend<PolicyAction<'TimelineNote'>>();
  expectTypeOf<TimelineNoteAction>().not.toExtend<PolicyAction<'List'>>();
});
