import { Result } from '@mikuroxina/mini-fn';

import type { EmailSender } from '../../../pkg/notification/model/emailSender.ts';

// Verification tokens are read from the database, so the mail itself does not need to be kept.
export class StubEmailSender implements EmailSender {
  async send(): Promise<Result.Result<Error, void>> {
    return Result.ok(undefined);
  }
}
