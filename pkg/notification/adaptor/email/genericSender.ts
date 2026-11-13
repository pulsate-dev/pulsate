import { Ether, Result } from '@mikuroxina/mini-fn';
import { createMessage } from '@upyo/core';
import { SmtpTransport } from '@upyo/smtp';

import {
  type EmailSender,
  emailSenderSymbol,
} from '../../model/emailSender.ts';

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

export class SmtpEmailSender implements EmailSender {
  readonly #smtpConfig: SmtpConfig;
  constructor(smtpConfig: SmtpConfig) {
    this.#smtpConfig = smtpConfig;
  }

  async send(
    to: string,
    subject: string,
    body: string,
  ): Promise<Result.Result<Error, void>> {
    const { host, port, user, pass, from } = this.#smtpConfig;
    // NOTE: Server replies can echo the recipient, and errors end up in the logs.
    const toError = (details: readonly unknown[]) =>
      Result.err(
        new Error('Failed to send email', {
          cause: details.map((v) => String(v).replaceAll(to, '<recipient>')),
        }),
      );

    try {
      const message = createMessage({
        from,
        to: to,
        subject: subject,
        content: {
          text: body,
        },
      });

      const res = await new SmtpTransport({
        host,
        port,
        secure: false,
        // NOTE: Some servers accept mail without authentication, and offering it to them fails.
        ...(user === '' ? {} : { auth: { user, pass } }),
      }).send(message);

      if (!res.successful) {
        return toError(res.errorMessages);
      }

      return Result.ok(undefined);
    } catch (e) {
      return toError([e]);
    }
  }
}

export const smtpEmailSender = (config: SmtpConfig) =>
  Ether.newEther(emailSenderSymbol, () => new SmtpEmailSender(config));
