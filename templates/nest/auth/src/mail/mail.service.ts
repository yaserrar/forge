import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import type { Env } from '../config/env.js';

export type MailMessage = { to: string; subject: string; text: string };

/** Sends email through Resend when RESEND_API_KEY is set; otherwise writes it to the log (development). */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly resend: Resend | null;
  private readonly from: string;

  constructor(config: ConfigService<Env, true>) {
    const key = config.get('RESEND_API_KEY', { infer: true });
    this.resend = key ? new Resend(key) : null;
    this.from = config.get('MAIL_FROM', { infer: true });
  }

  /** True when the email was sent (or logged). Never throws: a failed email must not fail the action that sent it. */
  async send(message: MailMessage): Promise<boolean> {
    if (!this.resend) {
      this.logger.log(
        `[email not sent: no RESEND_API_KEY] to=${message.to} subject="${message.subject}"\n${message.text}`,
      );
      return true;
    }
    const { error } = await this.resend.emails
      .send({ from: this.from, ...message })
      .catch((e: unknown) => ({ error: { message: e instanceof Error ? e.message : String(e) } }));
    if (error) {
      this.logger.error(`Email "${message.subject}" to ${message.to} failed: ${error.message}`);
      return false;
    }
    return true;
  }
}
