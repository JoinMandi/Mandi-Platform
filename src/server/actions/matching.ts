"use server";

import { revalidatePath } from "next/cache";
import type { MatchingScreen, MatchResult } from "@/lib/types/models";
import { requireAdminAal2 } from "@/server/auth";
import { matchingScreen, matchMember } from "@/server/matching";

/** /admin/matching (TP66): the queue and the doctors. Admin with MFA only. */
export async function fetchMatching(): Promise<MatchingScreen> {
  await requireAdminAal2();
  return matchingScreen();
}

/**
 * "Send Meet your doctor": records her match and queues TP37 signed by the
 * admin, once. Admin with MFA only.
 */
export async function chooseDoctor(pilotId: string, doctorId: string): Promise<MatchResult> {
  const admin = await requireAdminAal2();
  const result = await matchMember({ pilotId: String(pilotId), doctorId: String(doctorId), admin });
  if (result.ok) revalidatePath("/admin/matching");
  return result;
}
