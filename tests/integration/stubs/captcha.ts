import { Option } from '@mikuroxina/mini-fn';

import type { Captcha } from '../../../pkg/accounts/model/captcha.ts';
import { AccountCaptchaTokenInvalidError } from '../../../pkg/accounts/model/errors.ts';

export const INVALID_CAPTCHA_TOKEN = 'invalid-captcha-token';

// A token that always fails lets tests reach the rejection path without calling Cloudflare.
export class StubCaptchaValidator implements Captcha {
  async validate(token: string): Promise<Option.Option<Error>> {
    if (token !== INVALID_CAPTCHA_TOKEN) return Option.none();

    return Option.some(
      new AccountCaptchaTokenInvalidError('failed to verify captcha token', {
        cause: null,
      }),
    );
  }
}
