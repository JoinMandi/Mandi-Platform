/**
 * Email, through the outbox. Server only.
 *
 * - `queueEmail` runs inside the caller's transaction, beside the change that
 *   needs the email, so the email is queued only if that change commits. It
 *   checks the template's fields first and throws EmailParamsError (fields and
 *   reasons only) if any is unknown, missing or looks like health data. Only
 *   the results email takes an attachment (her PDF); it waits in
 *   web.email_attachments and is deleted once the email is sent or fails.
 * - `dispatchEmails` (the sweep job) claims pending rows, renders each (the
 *   fields are checked again), sends it through the mailer port once, and
 *   marks it sent. Claiming commits before sending, so a second sweep can't
 *   pick the same row up. Sent or finally failed, the address and fields are
 *   cleared.
 *
 * Fields are never logged: not here, not in the mailer.
 */
import {
  renderEmail,
  type EmailContext,
  type EmailLanguage,
  type EmailTemplate,
  type RenderedEmail,
  TEMPLATE_FIELDS,
} from "@/lib/domain/email-templates";
import { assertFields, EmailParamsError, type EmailParams } from "@/lib/domain/email-fields";
import { attachmentsFor, insertEmailAttachment, type NewEmailAttachment } from "@/server/data/email-attachments";
import type { Db } from "@/server/db/pool";
import { withService } from "@/server/db/withUser";
import {
  claimPendingEmails,
  enqueueEmail,
  markEmailFailed,
  markEmailSent,
} from "@/server/data/email-outbox";
import {
  isPlainAddress,
  replyToAddress,
  type MailAttachment,
  type MailHeader,
  type Mailer,
} from "@/server/integrations/mailer";
import { getMailer } from "@/server/integrations/ses-mailer";

const LANGS = new Set<string>(["en", "af", "zu", "xh"]);

/** Admin test sends go here by default. */
export const DEFAULT_TEST_TO = "dev@joinmandi.com";

export type TestRecipient = "dev" | "extra";

/**
 * Where an admin test send may go: dev@, and the one extra address in
 * EMAIL_TEST_TO if it is a plain address. That address must be verified in SES:
 * while SES is in sandbox mode, a send to anyone else is rejected.
 */
export function testRecipients(value: string | undefined = process.env.EMAIL_TEST_TO): { dev: string; extra: string | null } {
  const extra = value?.trim();
  return {
    dev: DEFAULT_TEST_TO,
    extra: extra && isPlainAddress(extra) && extra.toLowerCase() !== DEFAULT_TEST_TO ? extra : null,
  };
}

/** Staging, where the logo is hosted, unless APP_URL says otherwise. */
export const DEFAULT_EMAIL_ORIGIN = "https://staging.joinmandi.co.za";

export function emailContext(): EmailContext {
  const origin = (process.env.APP_URL?.trim() || DEFAULT_EMAIL_ORIGIN).replace(/\/$/, "");
  return { origin };
}

/**
 * List-Unsubscribe: a reply to the shared mailbox (a person stops them) and
 * the preferences page. No List-Unsubscribe-Post: one-click needs Stage 8's
 * My reminders to actually stop anything.
 */
export function unsubscribeHeaders(email: RenderedEmail, replyTo: string): MailHeader[] {
  const mailto = `mailto:${replyTo}?subject=${encodeURIComponent("Stop these emails")}`;
  return [{ name: "List-Unsubscribe", value: `<${mailto}>, <${email.unsubscribeUrl}>` }];
}

/** The only template that carries an attachment: her results PDF. */
export const ATTACHMENT_TEMPLATES: ReadonlySet<EmailTemplate> = new Set<EmailTemplate>(["results"]);

export async function queueEmail(
  db: Db,
  args: {
    key: string;
    template: EmailTemplate;
    lang: string | null;
    to: string;
    params?: EmailParams;
    attachments?: NewEmailAttachment[];
  },
): Promise<boolean> {
  const lang = (args.lang && LANGS.has(args.lang) ? args.lang : "en") as EmailLanguage;
  const params = assertFields(TEMPLATE_FIELDS[args.template], args.params ?? {}, emailContext());
  const attachments = args.attachments ?? [];
  if (attachments.length > 0 && !ATTACHMENT_TEMPLATES.has(args.template)) {
    throw new Error(`template ${args.template} takes no attachments`);
  }
  const queued = await enqueueEmail(db, {
    idempotency_key: args.key,
    template: args.template,
    language_code: lang,
    to_address: args.to,
    params,
  });
  if (queued) {
    for (let position = 0; position < attachments.length; position++) {
      await insertEmailAttachment(db, args.key, position, attachments[position]);
    }
  }
  return queued;
}

export interface DispatchResult {
  claimed: number;
  sent: number;
  retry: number;
  failed: number;
  /** The last failure code this run (e.g. NoAttachment, or the mailer's code). Codes only. */
  lastError?: string;
}

export interface DispatchDeps {
  mailer?: Mailer;
  service?: <T>(fn: (db: Db) => Promise<T>) => Promise<T>;
}

const BATCH = 25;
const MAX_PER_RUN = 100;

/** Sends pending outbox rows (or only the row with `key`). Never throws for a failed send. */
export async function dispatchEmails(
  opts: { key?: string } = {},
  deps: DispatchDeps = {},
): Promise<DispatchResult> {
  const mailer = deps.mailer ?? getMailer();
  const service = deps.service ?? withService;
  const ctx = emailContext();
  const replyTo = replyToAddress();
  const result: DispatchResult = { claimed: 0, sent: 0, retry: 0, failed: 0 };

  while (result.claimed < MAX_PER_RUN) {
    const batch = await service((db) =>
      claimPendingEmails(db, Math.min(BATCH, MAX_PER_RUN - result.claimed), opts.key),
    );
    if (batch.length === 0) break;
    result.claimed += batch.length;

    for (const row of batch) {
      let email: RenderedEmail;
      try {
        email = renderEmail(row.template, row.language_code, row.params ?? {}, ctx);
      } catch (err) {
        // A row that can't render never will: stop it now and clear it. The
        // error is ours (fields and reasons), but nothing of it is logged.
        const code = err instanceof EmailParamsError ? "InvalidParams" : "RenderFailed";
        const outcome = await service((db) => markEmailFailed(db, row.id, code, { final: true }));
        result[outcome]++;
        result.lastError = code;
        continue;
      }

      let attachments: MailAttachment[] = [];
      if (ATTACHMENT_TEMPLATES.has(row.template)) {
        attachments = (await service((db) => attachmentsFor(db, row.idempotency_key))).map((a) => ({
          filename: a.filename,
          contentType: a.content_type,
          content: a.content,
        }));
        // "PDF attached" without the PDF would be wrong: stop it and clear it.
        if (attachments.length === 0) {
          const outcome = await service((db) => markEmailFailed(db, row.id, "NoAttachment", { final: true }));
          result[outcome]++;
          result.lastError = "NoAttachment";
          continue;
        }
      }

      const sent = row.to_address
        ? await mailer.send({
            to: row.to_address,
            fromName: email.fromName,
            replyTo,
            subject: email.subject,
            text: email.text,
            html: email.html,
            headers: unsubscribeHeaders(email, replyTo),
            ...(attachments.length > 0 ? { attachments } : {}),
          })
        : ({ ok: false, code: "NoAddress" } as const);

      if (sent.ok) {
        await service((db) => markEmailSent(db, row.id, sent.messageId));
        result.sent++;
      } else {
        const outcome = await service((db) => markEmailFailed(db, row.id, sent.code));
        result[outcome]++;
        result.lastError = sent.code;
      }
    }
    if (opts.key) break;
  }
  return result;
}
