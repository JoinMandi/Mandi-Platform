"use server";

/**
 * Doctor onboarding (Stage 7c) at /d/welcome/[token]. Doctors are not users:
 * the private link's token is the only key. Rate limited per IP address, like
 * the page. Each call goes through src/server/doctor-onboarding.ts, where RLS
 * checks the link is live.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { onboardingAllowed, saveOnboardingSection, submitOnboarding, type SaveResult } from "@/server/doctor-onboarding";

type Limited = { ok: false; error: "rateLimited" };

export async function saveOnboardingSectionAction(token: string, section: string, data: unknown): Promise<SaveResult | Limited> {
  if (!onboardingAllowed(headers().get("x-forwarded-for"))) return { ok: false, error: "rateLimited" };
  const result = await saveOnboardingSection(token, section, data);
  if (result.ok) revalidatePath("/admin/doctors");
  return result;
}

export async function submitOnboardingAction(token: string, agreements: unknown): Promise<SaveResult | Limited> {
  if (!onboardingAllowed(headers().get("x-forwarded-for"))) return { ok: false, error: "rateLimited" };
  const result = await submitOnboarding(token, agreements);
  if (result.ok) revalidatePath("/admin/doctors");
  return result;
}
