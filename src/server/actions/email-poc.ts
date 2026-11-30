"use server";

import { randomUUID } from "node:crypto";
import {
  isEmailLanguage,
  isEmailTemplate,
  sampleParams,
} from "@/lib/domain/email-templates";
import { translator } from "@/lib/domain/locale-text";
import {
  buildResultsPdfModel,
  resultsPdfDate,
  resultsPdfFilename,
  sampleResultsAnswers,
} from "@/lib/domain/results-pdf";
import { requireAdminAal2 } from "@/server/auth";
import { withService } from "@/server/db/withUser";
import { dispatchEmails, emailContext, queueEmail, testRecipients } from "@/server/email";
import type { NewEmailAttachment } from "@/server/data/email-attachments";
import { renderResultsPdf } from "@/server/pdf/results-pdf";
import en from "../../../public/locales/en/common.json";
import zu from "../../../public/locales/zu/common.json";
import xh from "../../../public/locales/xh/common.json";
import af from "../../../public/locales/af/common.json";

const LOCALES = { en, zu, xh, af } as const;

/** `reason` is the outbox row's failure code (e.g. NoAttachment), shown to the admin. */
export type SesTestResult =
  | { ok: true }
  | { ok: false; error: "off" }
  | { ok: false; error: "failed" | "invalid"; reason: string };

/** The results email (TP22b) with a four-page PDF from fixed sample answers, as the real one carries. */
async function sampleAttachments(template: string, lang: keyof typeof LOCALES): Promise<NewEmailAttachment[] | undefined> {
  if (template !== "results") return undefined;
  const t = translator(LOCALES[lang], LOCALES.en);
  const model = buildResultsPdfModel(sampleResultsAnswers(), t, { lang, date: resultsPdfDate(lang, new Date()) });
  const content = await renderResultsPdf(model);
  return [{ filename: resultsPdfFilename(lang), content_type: "application/pdf", content }];
}

/**
 * Queues one template, filled with its sample fields, in the outbox and sends
 * that one row straight away (the sweep would otherwise pick it up within 15
 * minutes). To dev@, or to the one extra address in EMAIL_TEST_TO: the browser
 * only picks "dev" or "extra", never an address. Admin with MFA only, and only
 * when SES_POC_ENABLED is exactly "true" (unset means off). The results
 * email gets a sample PDF in the chosen language, so it sends like the real one.
 */
export async function sendSesTestEmail(
  template: string = "ses-test",
  lang: string = "en",
  recipient: string = "dev",
): Promise<SesTestResult> {
  await requireAdminAal2();
  if (process.env.SES_POC_ENABLED !== "true") return { ok: false, error: "off" };
  if (typeof template !== "string" || typeof lang !== "string") return { ok: false, error: "invalid", reason: "Invalid" };
  if (!isEmailTemplate(template) || !isEmailLanguage(lang)) return { ok: false, error: "invalid", reason: "Invalid" };
  const to = recipient === "dev" || recipient === "extra" ? testRecipients()[recipient] : null;
  if (!to) return { ok: false, error: "invalid", reason: "InvalidRecipient" };

  const key = `test:${template}:${randomUUID()}`;
  const params = sampleParams(template, emailContext().origin);
  const attachments = await sampleAttachments(template, lang);
  await withService((db) => queueEmail(db, { key, template, lang, to, params, attachments }));
  const result = await dispatchEmails({ key });
  return result.sent === 1 ? { ok: true } : { ok: false, error: "failed", reason: result.lastError ?? "NotSent" };
}
