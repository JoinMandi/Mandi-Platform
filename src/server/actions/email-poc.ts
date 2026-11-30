"use server";

import { randomUUID } from "node:crypto";
import {
  isEmailLanguage,
  isEmailTemplate,
  sampleParams,
} from "@/lib/domain/email-templates";
import { requireAdminAal2 } from "@/server/auth";
import { withService } from "@/server/db/withUser";
import { dispatchEmails, emailContext, queueEmail, testRecipients } from "@/server/email";

export type SesTestResult = { ok: true } | { ok: false; error: "off" | "failed" | "invalid" };

/**
 * Queues one template, filled with its sample fields, in the outbox and sends
 * that one row straight away (the sweep would otherwise pick it up within 15
 * minutes). To dev@, or to the one extra address in EMAIL_TEST_TO: the browser
 * only picks "dev" or "extra", never an address. Admin with MFA only, and only
 * when SES_POC_ENABLED is exactly "true" (unset means off).
 */
export async function sendSesTestEmail(
  template: string = "ses-test",
  lang: string = "en",
  recipient: string = "dev",
): Promise<SesTestResult> {
  await requireAdminAal2();
  if (process.env.SES_POC_ENABLED !== "true") return { ok: false, error: "off" };
  if (typeof template !== "string" || typeof lang !== "string") return { ok: false, error: "invalid" };
  if (!isEmailTemplate(template) || !isEmailLanguage(lang)) return { ok: false, error: "invalid" };
  const to = recipient === "dev" || recipient === "extra" ? testRecipients()[recipient] : null;
  if (!to) return { ok: false, error: "invalid" };

  const key = `test:${template}:${randomUUID()}`;
  const params = sampleParams(template, emailContext().origin);
  await withService((db) => queueEmail(db, { key, template, lang, to, params }));
  const result = await dispatchEmails({ key });
  return result.sent === 1 ? { ok: true } : { ok: false, error: "failed" };
}
