"use server";

import { requireAdminAal2 } from "@/server/auth";
import { sendSesEmail } from "@/server/ses";

/** Stage 2a proof of concept: fixed sender, fixed recipient, fixed text. */
const FROM = "Mandi <hello@joinmandi.com>";
const TO = "busi@joinmandi.com";
const SUBJECT = "Mandi test email through Amazon SES";
const TEXT = [
  "Hi Busi,",
  "",
  "This is a test from the Mandi platform, sent through Amazon SES in Cape Town (af-south-1) from hello@joinmandi.com.",
  "",
  "If it reached your inbox, sending works.",
  "",
  "Mandi",
].join("\n");

export type SesTestResult = { ok: true } | { ok: false; error: "off" | "failed" };

/**
 * Sends the one test email to Busi. Admin with MFA only, and only when
 * SES_POC_ENABLED is exactly "true" (unset means off).
 */
export async function sendSesTestEmail(): Promise<SesTestResult> {
  await requireAdminAal2();
  if (process.env.SES_POC_ENABLED !== "true") return { ok: false, error: "off" };
  const sent = await sendSesEmail({ from: FROM, to: TO, subject: SUBJECT, text: TEXT });
  return sent ? { ok: true } : { ok: false, error: "failed" };
}
