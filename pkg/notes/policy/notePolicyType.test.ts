import { expectTypeOf, it } from 'vitest';

import type { PolicyAction } from '../../internal/policy/policy.ts';
import type { NoteAttachmentRepository } from '../model/repository.ts';
import type { NoteAction, NoteReadScope } from './notePolicy.ts';

it('rejects actions from other policies', () => {
  expectTypeOf<PolicyAction<'Accounts'>>().not.toExtend<NoteAction>();
});

it('rejects structurally similar objects as a read scope', () => {
  expectTypeOf<{
    getNoteID: NoteReadScope['getNoteID'];
    getPrincipal: NoteReadScope['getPrincipal'];
  }>().not.toExtend<NoteReadScope>();
});

it('requires a read scope to fetch attachments for reading', () => {
  expectTypeOf<
    Parameters<NoteAttachmentRepository['scopedFindByNoteID']>[0]
  >().toEqualTypeOf<NoteReadScope>();
});
