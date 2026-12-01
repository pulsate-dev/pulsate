export class AccountSessionInvalidError extends Error {
  override readonly name = 'AccountSessionInvalidError' as const;
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.cause = options?.cause;
  }
}
