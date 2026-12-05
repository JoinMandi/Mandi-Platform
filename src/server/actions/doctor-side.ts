"use server";

/**
 * The outcome form (TP51) at /d/[token]/outcome. Doctors are not users: the
 * private link's token is the only key. Rate limited per IP address, like
 * the pages.
 */
import { headers } from "next/headers";
import { clientIpFrom } from "@/lib/domain/signin";
import { sendOutcome, type OutcomeResult } from "@/server/doctor-side";
import { doctorLinkLimiter } from "@/server/doctor-links";

export async function sendOutcomeAction(
  token: string,
  form: Record<string, unknown>,
): Promise<OutcomeResult | { ok: false; error: "rateLimited" }> {
  const ip = clientIpFrom(headers().get("x-forwarded-for"));
  if (!doctorLinkLimiter.allow(ip)) return { ok: false, error: "rateLimited" };
  return sendOutcome(token, form && typeof form === "object" ? form : {});
}
