import { z } from '@hono/zod-openapi';

export const notificationActorSchema = z.object({
  type: z.union([z.literal('account'), z.literal('system')]),
  id: z.string(),
  name: z.string(),
  nickname: z.string(),
  avatar: z.string().url().or(z.literal('')),
});

export const notificationBaseSchema = z.object({
  id: z.string(),
  actor: notificationActorSchema,
  createdAt: z.string().datetime(),
});

export const followedNotificationSchema = notificationBaseSchema.extend({
  type: z.literal('followed'),
});

export const followAcceptedNotificationSchema = notificationBaseSchema.extend({
  type: z.literal('followAccepted'),
});

export const followRequestedNotificationSchema = notificationBaseSchema.extend({
  type: z.literal('followRequested'),
});

export const mentionedNotificationSchema = notificationBaseSchema.extend({
  type: z.literal('mentioned'),
  noteId: z.string(),
});

export const renotedNotificationSchema = notificationBaseSchema.extend({
  type: z.literal('renoted'),
  noteId: z.string(),
});

export const reactedNotificationSchema = notificationBaseSchema.extend({
  type: z.literal('reacted'),
  noteId: z.string(),
  content: z.string(),
});

export const notificationSchema = z.union([
  followedNotificationSchema,
  followAcceptedNotificationSchema,
  followRequestedNotificationSchema,
  mentionedNotificationSchema,
  renotedNotificationSchema,
  reactedNotificationSchema,
]);

export const GetNotificationsResponseSchema = z.array(notificationSchema);

export const GetNotificationsQuerySchema = z.object({
  limit: z.coerce.number().min(1).max(50).default(30).optional(),
  after_id: z.string().optional().openapi({
    description:
      'Return notes after this notification ID. Specified notification is not included.',
  }),
  // NOTE: z.stringbool() is case-insensitive; "true", "1", "yes", "on", "y" and
  // "enabled" are true, "false", "0", "no", "off", "n" and "disabled" are false.
  include_read: z
    .stringbool()
    .default(false)
    .optional()
    .openapi({ type: 'boolean' }),
});

export const NotificationIDParamsSchema = z.object({
  id: z.string().openapi({
    description: 'Notification ID',
  }),
});
