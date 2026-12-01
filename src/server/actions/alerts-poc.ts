"use server";

import { matchNeededText, POC_PILOT_ID } from "@/lib/domain/alerts";
import { requireAdminAal2 } from "@/server/auth";
import { MakeAlerts } from "@/server/integrations/make-alerts";

export type AlertTestResult = { ok: true } | { ok: false; error: "off" } | { ok: false; error: "failed"; reason: string };

/**
 * Stage 6a proof of concept: posts "New member to match with a doctor. P-0001, R99 group, English." to #pilot-alerts
 * through the Make scenario. A fixed test ID, never a real participant's.
 * Admin with MFA only, and only when MAKE_ALERTS_POC_ENABLED is exactly
 * "true" (unset means off).
 */
export async function sendAlertTest(): Promise<AlertTestResult> {
  await requireAdminAal2();
  if (process.env.MAKE_ALERTS_POC_ENABLED !== "true") return { ok: false, error: "off" };
  const result = await new MakeAlerts().post({ text: matchNeededText(POC_PILOT_ID, "A", "en") });
  return result.ok ? { ok: true } : { ok: false, error: "failed", reason: result.code };
}
