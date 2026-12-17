import type { z } from '@hono/zod-openapi';
import { Cat, Option, Promise, type Result } from '@mikuroxina/mini-fn';
import type { Account, AccountID } from '../../../accounts/model/account.ts';
import type { AccountModuleFacade } from '../../../intermodule/account.ts';
import type {
  MentionedNotification,
  ReactedNotification,
  RenotedNotification,
} from '../../model/notification.ts';
import type {
  Notification,
  NotificationID,
} from '../../model/notificationBase.ts';
import type { FetchNotificationService } from '../../service/fetch.ts';
import type { MarkAsReadNotificationService } from '../../service/markAsRead.ts';
import type {
  GetNotificationsQuerySchema,
  GetNotificationsResponseSchema,
  NotificationIDParamsSchema,
  notificationBaseSchema,
  notificationSchema,
} from '../validator/schemas.ts';

export class NotificationController {
  readonly #markAsReadService: MarkAsReadNotificationService;
  readonly #fetchNotificationService: FetchNotificationService;
  readonly #accountModule: AccountModuleFacade;

  constructor(args: {
    markAsReadService: MarkAsReadNotificationService;
    fetchNotificationService: FetchNotificationService;
    accountModule: AccountModuleFacade;
  }) {
    this.#markAsReadService = args.markAsReadService;
    this.#fetchNotificationService = args.fetchNotificationService;
    this.#accountModule = args.accountModule;
  }

  async markAsRead(
    actorID: AccountID,
    { id }: z.infer<typeof NotificationIDParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'result',
        this.#markAsReadService.handle(id as NotificationID, actorID),
      )
      .finish(() => undefined);
  }

  async fetchNotifications(
    actorID: AccountID,
    {
      limit,
      after_id,
      include_read,
    }: z.infer<typeof GetNotificationsQuerySchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetNotificationsResponseSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'notifications',
        this.#fetchNotificationService.fetchByRecipientID(actorID, {
          includeRead: include_read ?? false,
          limit: !limit ? Option.none() : Option.some(limit),
          cursor: after_id
            ? Option.some({ type: 'after', id: after_id as NotificationID })
            : Option.none(),
        }),
      )
      .addMWith('accounts', ({ notifications }) =>
        this.#accountModule.fetchAccounts(
          notifications.map((v) => v.getActorID()),
        ),
      )
      .addMWith('avatars', ({ notifications }) =>
        this.#accountModule.fetchAccountAvatarHeaders(
          notifications.map((v) => v.getActorID()),
        ),
      )
      .finish(({ notifications, accounts, avatars }) => {
        const accountsMap = new Map(accounts.map((v) => [v.getID(), v]));
        return notifications.map((v) =>
          this.serializeNotification(v, accountsMap, avatars),
        );
      });
  }

  private serializeNotification(
    notification: Notification,
    accounts: Map<AccountID, Account>,
    avatars: Map<AccountID, { avatarURL: string }>,
  ): z.infer<typeof notificationSchema> {
    const baseFactory = (): z.infer<typeof notificationBaseSchema> => {
      const account = accounts.get(notification.getActorID());
      const avatar = avatars.get(notification.getActorID());
      if (!account) {
        throw new Error(
          'Account not found for notification actor ID: ' +
            notification.getActorID(),
        );
      }

      return {
        id: notification.getID(),
        actor: {
          type: notification.getActorType(),
          id: notification.getActorID(),
          name: account.getName(),
          nickname: account.getNickname(),
          avatar: avatar ? avatar.avatarURL : '',
        },
        createdAt: notification.getCreatedAt().toISOString(),
      };
    };

    // NOTE: cf. https://github.com/pulsate-dev/pulsate/issues/935
    switch (notification.getNotificationType()) {
      case 'followAccepted':
        return { type: 'followAccepted', ...baseFactory() };
      case 'followRequested':
        return { type: 'followRequested', ...baseFactory() };
      case 'followed':
        return { type: 'followed', ...baseFactory() };
      case 'mentioned': {
        const mentioned = notification as MentionedNotification;
        return {
          type: 'mentioned',
          noteId: mentioned.getActivityID(),
          ...baseFactory(),
        };
      }
      case 'reacted': {
        const reacted = notification as ReactedNotification;
        return {
          type: 'reacted',
          noteId: reacted.getSourceID(),
          // ToDo: リアクションを取得する
          content: '',
          ...baseFactory(),
        };
      }
      case 'renoted': {
        const renoted = notification as RenotedNotification;
        return {
          type: 'renoted',
          noteId: renoted.getActivityID(),
          ...baseFactory(),
        };
      }
    }
  }
}
