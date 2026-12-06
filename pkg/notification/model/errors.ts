export class NotificationInsufficientPermissionError extends Error {
  constructor(message: string, options: { cause: unknown }) {
    super(message);
    this.name = 'NotificationInsufficientPermissionError';
    this.cause = options.cause;
  }
}
