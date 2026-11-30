"use server";

import { randomUUID } from "node:crypto";
import { requireAdminAal2 } from "@/server/auth";
import { withService } from "@/server/db/withUser";
import { dispatchEmails, queueEmail } from "@/server/email";

/** Stage 2a proof of concept: fixed recipient, fixed template. */
const TO = "dev@joinmandi.com";

export type SesTestResult = { ok: true } | { ok: false; error: "off" | "failed" };

/**
 * Queues the test email in the outbox and sends that one row straight away
 * (the sweep would otherwise pick it up within 15 minutes). Admin with MFA
 * only, and only when SES_POC_ENABLED is exactly "true" (unset means off).
 */
export async function sendSesTestEmail(): Promise<SesTestResult> {
  await requireAdminAal2();
  if (process.env.SES_POC_ENABLED !== "true") return { ok: false, error: "off" };

  const key = `ses-test:${randomUUID()}`;
  await withService((db) => queueEmail(db, { key, template: "ses-test", lang: "en", to: TO }));
  const result = await dispatchEmails({ key });
  return result.sent === 1 ? { ok: true } : { ok: false, error: "failed" };
}
