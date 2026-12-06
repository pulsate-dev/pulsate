import { Logger } from 'tslog';

export const notificationModuleLogger = new Logger({
  // ToDo: Add configuration for logger
  type: 'pretty',
  name: 'NotificationModule',
});
