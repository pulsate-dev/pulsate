export class NotificationInsufficientPermissionError extends Error {
  constructor(message: string, options: { cause: unknown }) {
    super(message);
    this.name = 'NotificationInsufficientPermissionError';
    this.cause = options.cause;
  }
}

export class NotificationNotFoundError extends Error {
  constructor(message: string, options: { cause: unknown }) {
    super(message);
    this.name = 'NotificationNotFoundError';
    this.cause = options.cause;
  }
}

export class NotificationAlreadyReadError extends Error {
  constructor(message: string, options: { cause: unknown }) {
    super(message);
    this.name = 'NotificationAlreadyReadError';
    this.cause = options.cause;
  }
}
