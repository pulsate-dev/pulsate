import type { Context, TypedResponse } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Logger } from 'tslog';

type ErrorClass = new (...args: never[]) => Error;

/** Error classes by HTTP status and error code (status -> code -> classes). */
export type ErrorCodes = {
  readonly [Status in ContentfulStatusCode]?: Readonly<
    Record<string, ErrorClass | readonly ErrorClass[]>
  >;
};

type ErrorResponse = Response & TypedResponse<never, never, 'json'>;

const findResponse = (codes: ErrorCodes, error: Error) => {
  for (const [status, byCode] of Object.entries(codes)) {
    for (const [code, classes] of Object.entries(byCode)) {
      const errorClasses = [classes].flat();
      if (errorClasses.some((errorClass) => error instanceof errorClass)) {
        return { code, status: Number(status) as ContentfulStatusCode };
      }
    }
  }
  return undefined;
};

/**
 * Creates a function that converts an error into a JSON error response.
 * - `overrides` take precedence over `codes`
 * - Unmapped errors become `INTERNAL_ERROR` (500)
 * - The return type is widened because the status is decided at runtime
 */
export const createErrorResponseMapper =
  (codes: ErrorCodes, logger: Logger<unknown>) =>
  (c: Context, error: Error, overrides: ErrorCodes = {}): ErrorResponse => {
    logger.warn(error);

    const response =
      findResponse(overrides, error) ?? findResponse(codes, error);
    if (response === undefined) {
      logger.error('Uncaught error', error);
      return c.json({ error: 'INTERNAL_ERROR' as const }, 500) as ErrorResponse;
    }

    return c.json({ error: response.code }, response.status) as ErrorResponse;
  };
