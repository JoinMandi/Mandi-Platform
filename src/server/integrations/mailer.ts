/**
 * Mailer port. The dispatcher depends on this interface, not on SES, so it can
 * be tested with a fake and the provider can change without touching it.
 * Server only.
 */

/**
 * The one sending address. It must match the IAM `ses:FromAddress` condition
 * in infra/compute.tf, which checks the bare address only. The display name
 * is always "Mandi".
 */
export const MAIL_FROM_ADDRESS = "hello@joinmandi.com";
export const DEFAULT_FROM_NAME = "Mandi";

/** Replies reach a person: the shared hello@ mailbox unless EMAIL_REPLY_TO says otherwise. */
export const DEFAULT_REPLY_TO = "hello@joinmandi.com";

const PLAIN_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** True for one plain address, nothing else (no name, no list). */
export function isPlainAddress(value: string): boolean {
  return PLAIN_ADDRESS.test(value);
}

/** EMAIL_REPLY_TO if it is one plain address, otherwise the default. */
export function replyToAddress(value: string | undefined = process.env.EMAIL_REPLY_TO): string {
  const v = value?.trim();
  return v && PLAIN_ADDRESS.test(v) ? v : DEFAULT_REPLY_TO;
}

/**
 * `Name <hello@joinmandi.com>`. A name with a comma or other specials is
 * quoted; quotes, backslashes and line breaks are dropped so it can't break
 * the header.
 */
export function fromHeader(name: string = DEFAULT_FROM_NAME): string {
  const clean = name.replace(/["\\\r\n<>]/g, "").trim() || DEFAULT_FROM_NAME;
  const display = /^[A-Za-z0-9 !#$%&'*+\-/=?^_`{|}~]+$/.test(clean) ? clean : `"${clean}"`;
  return `${display} <${MAIL_FROM_ADDRESS}>`;
}

/** Kept for callers that send as plain "Mandi". */
export const MAIL_FROM = fromHeader(DEFAULT_FROM_NAME);

export interface MailHeader {
  name: string;
  value: string;
}

export interface MailAttachment {
  filename: string;
  contentType: string;
  content: Uint8Array;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Display name only; the address is always MAIL_FROM_ADDRESS. */
  fromName?: string;
  replyTo?: string;
  headers?: MailHeader[];
  /** Files to attach (the results PDF). Never logged. */
  attachments?: MailAttachment[];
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
