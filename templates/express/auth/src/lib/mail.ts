import type { Logger } from 'pino';
import { Resend } from 'resend';
import type { Env } from '../config/env.js';

export type MailMessage = { to: string; subject: string; text: string };

/** True when the email was sent (or logged). Never throws: a failed email must not fail the action that sent it. */
export type Mailer = { send(message: MailMessage): Promise<boolean> };

/** Sends through Resend when RESEND_API_KEY is set; otherwise writes the email to the log (development). */
export function createMailer(env: Pick<Env, 'RESEND_API_KEY' | 'MAIL_FROM'>, logger: Logger): Mailer {
  const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
  return {
    async send(message) {
      if (!resend) {
        logger.info(
          `[email not sent: no RESEND_API_KEY] to=${message.to} subject="${message.subject}"\n${message.text}`,
        );
        return true;
      }
      const { error } = await resend.emails
        .send({ from: env.MAIL_FROM, ...message })
        .catch((e: unknown) => ({ error: { message: e instanceof Error ? e.message : String(e) } }));
      if (error) {
        logger.error(`Email "${message.subject}" to ${message.to} failed: ${error.message}`);
        return false;
      }
      return true;
    },
  };
}
