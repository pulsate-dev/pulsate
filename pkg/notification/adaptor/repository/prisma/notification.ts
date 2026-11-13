import { Ether, Option, Result } from '@mikuroxina/mini-fn';

import type { AccountID } from '../../../../accounts/model/account.ts';
import type {
  Prisma,
  PrismaClient,
} from '../../../../adaptors/prisma/client.ts';
import type { NoteID } from '../../../../notes/model/note.ts';
import type { ReactionID } from '../../../../notes/model/reaction.ts';
import { NotificationNotFoundError } from '../../../model/errors.ts';
import {
  FollowAcceptedNotification,
  FollowedNotification,
  FollowRequestedNotification,
  MentionedNotification,
  ReactedNotification,
  RenotedNotification,
} from '../../../model/notification.ts';
import type {
  Notification,
  NotificationActorType,
  NotificationID,
  NotificationType,
} from '../../../model/notificationBase.ts';
import {
  NOTIFICATION_DEFAULT_LIMIT,
  NOTIFICATION_MAX_LIMIT,
  type NotificationFilter,
  type NotificationRepository,
  notificationRepoSymbol,
} from '../../../model/repository/notification.ts';

/**
 * NOTE:
 * - 0 is reserved.
 * - followed -> 1
 * - followRequested -> 2
 * - followAccepted -> 3
 * - mentioned -> 4
 * - renoted ->  5
 * - reacted ->  6
 *
 * NOTE: **DO NOT CHANGE THIS TYPE MAP!\
 * CHANGING THIS MAP MAY BRAKE THE CONVERSION BETWEEN THE DATABASE AND THE MODEL!**
 */
const NOTIFICATION_TYPE_MAP = {
  followed: 1,
  followRequested: 2,
  followAccepted: 3,
  mentioned: 4,
  renoted: 5,
  reacted: 6,
} as const satisfies Record<NotificationType, number>;
const NOTIFICATION_TYPE_CODE_MAP: Record<number, NotificationType> = [];

for (const [k, v] of Object.entries(NOTIFICATION_TYPE_MAP)) {
  if (v in NOTIFICATION_TYPE_CODE_MAP) throw new Error('Duplicate value');

  NOTIFICATION_TYPE_CODE_MAP[v] = k as NotificationType;
}
Object.freeze(NOTIFICATION_TYPE_CODE_MAP);

export class PrismaNotificationRepository implements NotificationRepository {
  readonly #prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.#prisma = prisma;
  }

  #serialize(notification: Notification): Prisma.NotificationCreateInput {
    const data: Prisma.NotificationCreateInput = {
      id: notification.getID(),
      recipient: {
        connect: {
          id: notification.getRecipientID(),
        },
      },
      notificationType:
        NOTIFICATION_TYPE_MAP[notification.getNotificationType()],
      actorType: notification.getActorType(),
      actor: {
        connect: {
          id: notification.getActorID(),
        },
      },
      sourceID: '',
      activityID: '',
      createdAt: notification.getCreatedAt(),
      readAt: null,
    };

    if (
      notification instanceof RenotedNotification ||
      notification instanceof ReactedNotification
    ) {
      return {
        ...data,
        sourceID: notification.getSourceID(),
        activityID: notification.getActivityID(),
      };
    }

    if (notification instanceof MentionedNotification) {
      return { ...data, activityID: notification.getActivityID() };
    }

    return data;
  }

  private serializeReadFilter({
    includeRead,
    cursor,
  }: NotificationFilter): Prisma.NotificationWhereInput {
    if (includeRead) {
      return {};
    }
    // NOTE: Prisma returns nothing when the cursor row is filtered out, so it stays even if it has been read.
    return {
      OR: [
        { readAt: null },
        ...(Option.isSome(cursor) ? [{ id: Option.unwrap(cursor).id }] : []),
      ],
    };
  }

  private serializeFilter(
    filter: NotificationFilter,
  ): Prisma.NotificationFindManyArgs {
    const orderBy = () => {
      if (Option.isNone(filter.cursor)) {
        // default: desc
        return 'desc';
      }
      const cursor = Option.unwrap(filter.cursor);
      if (cursor.type === 'before') {
        return 'desc';
      }

      return 'asc';
    };
    const cursor = () => {
      if (Option.isNone(filter.cursor)) {
        return undefined;
      }
      const cursor = Option.unwrap(filter.cursor);
      if (cursor.type === 'before') {
        return {
          cursor: {
            id: cursor.id,
          },
          skip: 1,
        };
      }

      return {
        cursor: {
          id: cursor.id,
        },
        skip: 1,
      };
    };

    return {
      orderBy: {
        // default: desc, if afterID specified: asc
        createdAt: orderBy(),
      },
      ...cursor(),
      take: Option.isSome(filter.limit)
        ? Option.unwrap(filter.limit)
        : NOTIFICATION_DEFAULT_LIMIT,
    };
  }

  private deserialize(
    notification: Awaited<
      ReturnType<PrismaClient['notification']['findUnique']>
    >,
  ): Result.Result<Error, Notification> {
    if (!notification) {
      return Result.err(
        new NotificationNotFoundError('Notification not found', {
          cause: null,
        }),
      );
    }
    const notificationType =
      NOTIFICATION_TYPE_CODE_MAP[notification.notificationType];
    if (!notificationType) {
      return Result.err(new Error('Invalid notification type'));
    }

    const baseArgs = {
      id: notification.id as NotificationID,
      recipientID: notification.recipientID as AccountID,
      notificationType,
      actorType: notification.actorType as NotificationActorType,
      actorID: notification.actorID as AccountID,
      createdAt: notification.createdAt,
      readAt: notification.readAt
        ? Option.some(notification.readAt)
        : Option.none(),
    };

    switch (notificationType) {
      case 'followAccepted':
        return Result.ok(
          FollowAcceptedNotification.reconstruct({
            ...baseArgs,
            notificationType: 'followAccepted',
          }),
        );
      case 'followed':
        return Result.ok(
          FollowedNotification.reconstruct({
            ...baseArgs,
            notificationType: 'followed',
          }),
        );
      case 'followRequested':
        return Result.ok(
          FollowRequestedNotification.reconstruct({
            ...baseArgs,
            notificationType: 'followRequested',
          }),
        );
      case 'mentioned':
        return Result.ok(
          MentionedNotification.reconstruct({
            ...baseArgs,
            notificationType: 'mentioned',
            activityID: notification.activityID as NoteID,
          }),
        );
      case 'renoted':
        return Result.ok(
          RenotedNotification.reconstruct({
            ...baseArgs,
            notificationType: 'renoted',
            activityID: notification.activityID as NoteID,
            sourceID: notification.sourceID as NoteID,
          }),
        );
      case 'reacted':
        return Result.ok(
          ReactedNotification.reconstruct({
            ...baseArgs,
            notificationType: 'reacted',
            activityID: notification.activityID as ReactionID,
            sourceID: notification.sourceID as NoteID,
          }),
        );
      default:
        return Result.err(new Error('Failed to deserialize data.'));
    }
  }

  async create(
    notification: Notification,
  ): Promise<Result.Result<Error, void>> {
    try {
      await this.#prisma.notification.create({
        data: this.#serialize(notification),
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(e as unknown as Error);
    }
  }

  async findByID(
    id: NotificationID,
  ): Promise<Result.Result<Error, Notification>> {
    try {
      const res = await this.#prisma.notification.findUnique({
        where: {
          id: id,
        },
      });
      return this.deserialize(res);
    } catch (e) {
      return Result.err(e as unknown as Error);
    }
  }
  async findByRecipientID(
    recipientID: AccountID,
    filter: NotificationFilter,
  ): Promise<Result.Result<Error, Notification[]>> {
    try {
      if (Option.isSome(filter.limit)) {
        if (Option.unwrap(filter.limit) > NOTIFICATION_MAX_LIMIT) {
          // ToDo: Define NotificationCursorLimitOutOfRangeError
          return Result.err(new Error('Limit exceeds the maximum value'));
        }
      }

      const res = await this.#prisma.notification.findMany({
        where: {
          recipientID: recipientID,
          ...this.serializeReadFilter(filter),
        },
        ...this.serializeFilter(filter),
      });

      const notificationsRes = res.map((n) => this.deserialize(n));
      const notifications = notificationsRes
        .filter(Result.isOk)
        .map(Result.unwrap);

      if (notificationsRes.length !== notifications.length) {
        return Result.err(new Error('Failed to deserialize'));
      }

      return Result.ok(notifications);
    } catch (e) {
      return Result.err(e as unknown as Error);
    }
  }

  async updateReadAt(
    notification: Notification,
  ): Promise<Result.Result<Error, void>> {
    try {
      if (Option.isNone(notification.getReadAt())) {
        // ToDo: Define NotificationReadAtNotSetError
        return Result.err(new Error('ReadAt is not set'));
      }

      await this.#prisma.notification.update({
        where: {
          id: notification.getID(),
        },
        data: {
          readAt: Option.unwrap(notification.getReadAt()),
        },
      });
      return Result.ok(undefined);
    } catch (e) {
      return Result.err(e as unknown as Error);
    }
  }
}
export const prismaNotificationRepo = (client: PrismaClient) =>
  Ether.newEther(
    notificationRepoSymbol,
    () => new PrismaNotificationRepository(client),
  );
