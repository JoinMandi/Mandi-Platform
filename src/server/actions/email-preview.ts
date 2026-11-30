"use server";

import {
  isEmailLanguage,
  isEmailTemplate,
  renderEmail,
  sampleParams,
} from "@/lib/domain/email-templates";
import type { EmailPreview } from "@/lib/types/models";
import { requireAdminAal2 } from "@/server/auth";
import { emailContext, testRecipients } from "@/server/email";
import { fromHeader, replyToAddress } from "@/server/integrations/mailer";

/**
 * /admin/checks: one template in one language, rendered with its sample
 * fields, exactly as the outbox would send it. Admin with MFA only. Nothing is
 * queued or sent, and no member data is read.
 */
export async function previewEmail(template: string, lang: string): Promise<EmailPreview> {
  await requireAdminAal2();
  if (typeof template !== "string" || typeof lang !== "string" || !isEmailTemplate(template) || !isEmailLanguage(lang)) {
    throw new Error("Unknown template or language");
  }
  const ctx = emailContext();
  const email = renderEmail(template, lang, sampleParams(template, ctx.origin), ctx);
  return {
    template,
    lang,
    written: email.written,
    status: email.status,
    from: fromHeader(email.fromName),
    replyTo: replyToAddress(),
    testTo: testRecipients(),
    subject: email.subject,
    preheader: email.preheader,
    html: email.html,
    text: email.text,
  };
}
