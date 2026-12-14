import { Ether, Option } from '@mikuroxina/mini-fn';
import { createMiddleware } from 'hono/factory';

import { toAccountErrorResponse } from '../../handler/errors.ts';
import { type Captcha, captchaSymbol } from '../../model/captcha.ts';
import { AccountCaptchaTokenInvalidError } from '../../model/errors.ts';

export class CaptchaMiddleware {
  readonly #captcha: Captcha;
  constructor(captcha: Captcha) {
    this.#captcha = captcha;
  }

  handle() {
    return createMiddleware(async (c, next) => {
      // This runs before the request validator, so the body may be anything.
      const body: unknown = await c.req.json().catch(() => null);
      const token = (body as { captcha_token?: unknown } | null)?.captcha_token;
      if (typeof token !== 'string' || token === '') {
        return toAccountErrorResponse(
          c,
          new AccountCaptchaTokenInvalidError('captcha token is required', {
            cause: null,
          }),
        );
      }

      const error = await this.#captcha.validate(token);
      if (Option.isSome(error)) {
        return toAccountErrorResponse(c, Option.unwrap(error));
      }

      return await next();
    });
  }
}
export const captchaMiddlewareSymbol =
  Ether.newEtherSymbol<CaptchaMiddleware>();
export const captchaMiddleware = Ether.newEther(
  captchaMiddlewareSymbol,
  ({ captcha }) => new CaptchaMiddleware(captcha),
  {
    captcha: captchaSymbol,
  },
);
