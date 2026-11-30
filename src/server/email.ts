/**
 * Email, through the outbox. Server only.
 *
 * - `queueEmail` runs inside the caller's transaction, beside the change that
 *   needs the email, so the email is queued only if that change commits.
 * - `dispatchEmails` (the sweep job) claims pending rows, sends each through
 *   the mailer port once, and marks it sent. Claiming commits before sending,
 *   so a second sweep can't pick the same row up.
 *
 * Templates take only a language (src/lib/domain/email-templates.ts): no
 * score, symptom or medicine can reach an email.
 */
import { renderEmail, type EmailLanguage, type EmailTemplate } from "@/lib/domain/email-templates";
import type { Db } from "@/server/db/pool";
import { withService } from "@/server/db/withUser";
import {
  claimPendingEmails,
  enqueueEmail,
  markEmailFailed,
  markEmailSent,
} from "@/server/data/email-outbox";
import type { Mailer } from "@/server/integrations/mailer";
import { getMailer } from "@/server/integrations/ses-mailer";

const LANGS = new Set<string>(["en", "af", "zu", "xh"]);

export function queueEmail(
  db: Db,
  args: { key: string; template: EmailTemplate; lang: string | null; to: string },
): Promise<boolean> {
  const lang = (args.lang && LANGS.has(args.lang) ? args.lang : "en") as EmailLanguage;
  return enqueueEmail(db, {
    idempotency_key: args.key,
    template: args.template,
    language_code: lang,
    to_address: args.to,
  });
}

export interface DispatchResult {
  claimed: number;
  sent: number;
  retry: number;
  failed: number;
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
  const result: DispatchResult = { claimed: 0, sent: 0, retry: 0, failed: 0 };

  while (result.claimed < MAX_PER_RUN) {
    const batch = await service((db) =>
      claimPendingEmails(db, Math.min(BATCH, MAX_PER_RUN - result.claimed), opts.key),
    );
    if (batch.length === 0) break;
    result.claimed += batch.length;

    for (const row of batch) {
      const email = renderEmail(row.template, row.language_code);
      const sent = row.to_address
        ? await mailer.send({ to: row.to_address, subject: email.subject, text: email.text })
        : ({ ok: false, code: "NoAddress" } as const);

      if (sent.ok) {
        await service((db) => markEmailSent(db, row.id, sent.messageId));
        result.sent++;
      } else {
        const outcome = await service((db) => markEmailFailed(db, row.id, sent.code));
        result[outcome]++;
      }
    }
    if (opts.key) break;
  }
  return result;
}
