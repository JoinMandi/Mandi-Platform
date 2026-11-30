/**
 * Mailer port. The dispatcher depends on this interface, not on SES, so it can
 * be tested with a fake and the provider can change without touching it.
 * Server only.
 */

/** The one sender. Its address must match the IAM `ses:FromAddress` condition in infra/compute.tf. */
export const MAIL_FROM = "Mandi <hello@joinmandi.com>";

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

export type SendResult =
  | { ok: true; messageId: string }
  | { ok: false; code: string };

export interface Mailer {
  send(email: OutgoingEmail): Promise<SendResult>;
}

const EMAIL_IN_TEXT = /[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+/g;

/** Strips anything that looks like an email address, so an AWS error message is safe to log. */
export function redactAddresses(message: string): string {
  return message.replace(EMAIL_IN_TEXT, "[address]");
}
