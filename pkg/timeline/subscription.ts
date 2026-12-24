import { Result } from '@mikuroxina/mini-fn';
import * as v from 'valibot';
import type {
  EventSubscriber,
  EventSubscription,
} from '../internal/event/mod.ts';
import type { AnyDomainEvent } from '../internal/event/type.ts';
import {
  accountEventHandlerInstance,
  noteEventHandlerInstance,
} from './deps.ts';

const noteCreatedPayloadSchema = v.object({
  authorID: v.string(),
  visibility: v.picklist(['PUBLIC', 'HOME', 'FOLLOWERS', 'DIRECT']),
});

const noteRenotedPayloadSchema = v.object({
  originalNoteID: v.string(),
});

export function validateNoteTimelineEvent(event: AnyDomainEvent): boolean {
  switch (event.eventName) {
    case 'note.created':
      return v.safeParse(noteCreatedPayloadSchema, event.payload).success;
    case 'note.renoted':
      return v.safeParse(noteRenotedPayloadSchema, event.payload).success;
    default:
      return false;
  }
}

export async function startTimelineEventSubscriptions(
  subscriber: EventSubscriber,
): Promise<Result.Result<Error, EventSubscription>> {
  const notes = await subscriber.subscribe({
    id: 'timeline-push-note-v1',
    subjects: ['note.created', 'note.renoted'],
    handler: noteEventHandlerInstance.handle,
    validatePayload: validateNoteTimelineEvent,
    ackWaitMs: 30000,
  });
  if (Result.isErr(notes)) {
    return notes;
  }

  // Not added to the subjects above, because an existing durable consumer is rejected when its subjects differ.
  const accounts = await subscriber.subscribe({
    id: 'timeline-delete-frozen-v1',
    subjects: ['account.admin.frozen'],
    handler: accountEventHandlerInstance.handle,
    validatePayload: (event) => typeof event.target === 'string',
    ackWaitMs: 30000,
  });
  if (Result.isErr(accounts)) {
    await Result.unwrap(notes).stop();
    return accounts;
  }

  return Result.ok({
    stop: async () => {
      const stopped = await Promise.all([
        Result.unwrap(notes).stop(),
        Result.unwrap(accounts).stop(),
      ]);
      return stopped.find(Result.isErr) ?? Result.ok(undefined);
    },
  });
}
