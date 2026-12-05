"use server";

/**
 * Her doctor's mutations (Stage 7a). Each checks she is a member
 * (requireMember), then goes through src/server/her-doctor.ts.
 *
 * - giveRecordingAndBook (TP39, C): saves C4, then returns her doctor's
 *   first-appointment link with her pilot ID, or null after telling the team.
 * - askForTime (C): her doctor has no link; the team is alerted by pilot ID.
 * - sendBeforeConsultation (TP46): her answers, until her first appointment.
 * - seeSooner (TP44b): the reason goes onto her summary; returns the
 *   15-minute link.
 * - seeAnotherDoctor (TP44b): the team is alerted by pilot ID.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  askForAnotherDoctor,
  askSooner,
  askTeamForTime,
  bookingUrlFor,
  giveRecordingConsent,
  saveHerIntake,
  type IntakeSave,
  type SoonerResult,
} from "@/server/her-doctor";
import { requireMember } from "@/server/member";

function revalidateMemberArea() {
  revalidatePath("/my-journey", "layout");
}

export async function giveRecordingAndBook(agreed: boolean): Promise<{ ok: true; url: string | null } | { ok: false }> {
  const m = await requireMember("/my-journey/doctor/recording");
  if (agreed !== true) return { ok: false };
  try {
    await giveRecordingConsent(m);
  } catch {
    console.error("[her-doctor] C4 save failed");
    return { ok: false };
  }
  const url = await bookingUrlFor(m, "first");
  if (!url) await askTeamForTime(m, "first");
  revalidateMemberArea();
  return { ok: true, url };
}

export async function askForTime(): Promise<void> {
  const m = await requireMember("/my-journey/doctor");
  await askTeamForTime(m, "first");
  redirect("/my-journey/doctor?asked=1");
}

export async function sendBeforeConsultation(answers: unknown): Promise<IntakeSave> {
  const m = await requireMember("/my-journey/doctor/before");
  const result = await saveHerIntake(m, answers, new Date());
  if (result.ok) revalidateMemberArea();
  return result;
}

export async function seeSooner(reason: unknown, note: unknown): Promise<SoonerResult> {
  const m = await requireMember("/my-journey/doctor/sooner");
  return askSooner(m, reason, note);
}

export async function seeAnotherDoctor(): Promise<{ ok: boolean }> {
  const m = await requireMember("/my-journey/doctor/sooner");
  return { ok: await askForAnotherDoctor(m, new Date()) };
}
