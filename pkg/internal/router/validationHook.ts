import type { OpenAPIHono } from '@hono/zod-openapi';
import type { Env } from 'hono';
import { routePath } from 'hono/route';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Logger } from 'tslog';

type DefaultHook<E extends Env> = NonNullable<
  NonNullable<ConstructorParameters<typeof OpenAPIHono<E>>[0]>['defaultHook']
>;

/**
 * Maps one failed request constraint to the domain error code the API documents for it.
 * - `method` and `path` are matched against the route pattern (e.g. `/v0/accounts/:name`); omitted means any route
 * - `issue` is the Zod issue code (e.g. `too_big`, `too_small`, `invalid_format`)
 */
export interface ValidationRule {
  readonly method?: string;
  readonly path?: string;
  readonly target: 'json' | 'query' | 'param' | 'form' | 'header' | 'cookie';
  readonly field: string;
  readonly issue: string;
  readonly status: ContentfulStatusCode;
  readonly error: string;
}

/**
 * Creates a `defaultHook` that replaces the raw Zod error with the API's own error response.
 * - A failure matching a rule becomes that rule's status and error code
 * - Any other failure becomes `INTERNAL_ERROR` (500): the API documents no code for it, so it is treated as a gap in the rules rather than invented as a new code
 */
export const createValidationHook =
  <E extends Env>(
    rules: readonly ValidationRule[],
    logger: Logger<unknown>,
  ): DefaultHook<E> =>
  (result, c) => {
    if (result.success) {
      return;
    }

    const method = c.req.method;
    const path = routePath(c);
    const rule = result.error.issues
      .map((issue) =>
        rules.find(
          (r) =>
            (r.method === undefined || r.method === method) &&
            (r.path === undefined || r.path === path) &&
            r.target === result.target &&
            r.field === issue.path[0] &&
            r.issue === issue.code,
        ),
      )
      .find((r) => r !== undefined);

    logger.warn('Request validation failed', {
      method,
      path,
      target: result.target,
      issues: result.error.issues,
    });
    if (rule === undefined) {
      return c.json({ error: 'INTERNAL_ERROR' as const }, 500);
    }
    return c.json({ error: rule.error }, rule.status);
  };
