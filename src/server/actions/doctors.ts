"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/auth";
import { withUser } from "@/server/db/withUser";
import { doctorFormIssues, type DoctorFormIssue } from "@/lib/domain/doctor-profile";
import { liveAllowed } from "@/lib/domain/doctor-onboarding";
import { extraQuestionsFor } from "@/lib/domain/extra-questions";
import { memberTranslator } from "@/server/member-text";
import {
  listDoctors,
  listDoctorContacts,
  insertDoctor,
  updateDoctor,
  deleteDoctor,
  saveDoctorContact,
  doctorById,
  type DoctorInput,
} from "@/server/data/doctors";
import { listOnboarding, onboardingFor } from "@/server/data/doctor-onboarding";
import { listDoctorApplications } from "@/server/data/exhibition-signups";
import { sendOnboardingLink, type SendResult } from "@/server/doctor-onboarding";
import { storeDoctorPhoto } from "@/server/doctor-photos";
import type { DoctorOnboardingRow, DoctorRow } from "@/lib/types/database";
import type { DoctorApplicationListItem, DoctorOnboardingAnswers } from "@/lib/types/models";

export async function fetchDoctors(): Promise<DoctorRow[]> {
  const actor = await requireAdmin();
  return withUser({ id: actor.id, role: actor.role }, (db) => listDoctors(db));
}

/** Applications from the doctor application form, newest first. Read-only. */
export async function fetchDoctorApplications(): Promise<DoctorApplicationListItem[]> {
  const actor = await requireAdmin();
  return withUser({ id: actor.id, role: actor.role }, (db) => listDoctorApplications(db));
}

/** Each doctor's address for the new appointment email (TP47), by doctor id. Admin only. */
export async function fetchDoctorEmails(): Promise<Record<string, string>> {
  const actor = await requireAdmin();
  const rows = await withUser({ id: actor.id, role: actor.role }, (db) => listDoctorContacts(db));
  return Object.fromEntries(rows.filter((r) => r.appointment_email).map((r) => [r.doctor_id, r.appointment_email!]));
}

/** Each doctor's onboarding row (Stage 7c), by doctor id. Admin only. */
export async function fetchDoctorOnboarding(): Promise<Record<string, DoctorOnboardingRow>> {
  const actor = await requireAdmin();
  const rows = await withUser({ id: actor.id, role: actor.role }, (db) => listOnboarding(db));
  return Object.fromEntries(rows.map((r) => [r.doctor_id, r]));
}

/** Everything she filled in on her onboarding link, read-only. Admin only. */
export async function fetchOnboardingAnswers(doctorId: string): Promise<DoctorOnboardingAnswers | null> {
  const actor = await requireAdmin();
  return withUser({ id: actor.id, role: actor.role }, async (db) => {
    const [doctor, onboarding] = await Promise.all([doctorById(db, doctorId), onboardingFor(db, doctorId)]);
    if (!doctor) return null;
    const t = memberTranslator("en");
    const extraTitles = extraQuestionsFor(onboarding?.extra_questions ?? []).map((q) => t(`doctorSide.onboarding.extra.${q.id}.title`));
    return { doctor, onboarding, extraTitles };
  });
}

/** "Send onboarding link" / "Send again": a new link, emailed; the old one stops working. Admin only. */
export async function sendOnboardingLinkAction(doctorId: string): Promise<SendResult> {
  const actor = await requireAdmin();
  const result = await sendOnboardingLink({ doctorId, adminId: actor.id });
  revalidatePath("/admin/doctors");
  return result;
}

/**
 * Saves a profile and its appointment email. Booking links must be https
 * (any system); the address is kept apart from the public profile. Going
 * Live (published) is refused until she has submitted her onboarding.
 */
export async function saveDoctor(
  id: string | null,
  input: DoctorInput,
  appointmentEmail: string | null = null,
): Promise<{ ok: true } | { ok: false; issues: DoctorFormIssue[] }> {
  const actor = await requireAdmin();
  const email = appointmentEmail?.trim() || null;
  const issues = doctorFormIssues({ ...input, appointment_email: email });
  if (issues.length > 0) return { ok: false, issues };
  const refused = await withUser({ id: actor.id, role: actor.role }, async (db) => {
    const [before, onboarding] = id ? await Promise.all([doctorById(db, id), onboardingFor(db, id)]) : [null, null];
    if (!liveAllowed(Boolean(before?.published), input.published, onboarding?.status ?? null)) return true;
    const doctorId = id ? (await updateDoctor(db, id, input), id) : await insertDoctor(db, input);
    if (doctorId) await saveDoctorContact(db, doctorId, email);
    return false;
  });
  if (refused) return { ok: false, issues: ["live"] };
  revalidatePath("/admin/doctors");
  return { ok: true };
}

export async function removeDoctor(id: string): Promise<void> {
  const actor = await requireAdmin();
  await withUser({ id: actor.id, role: actor.role }, (db) => deleteDoctor(db, id));
  revalidatePath("/admin/doctors");
}

/** JPEG or PNG up to 5 MB, checked on the server like the doctor's own upload. */
export async function uploadDoctorPhotoAction(file: File): Promise<string | null> {
  await requireAdmin();
  const stored = await storeDoctorPhoto(file);
  return stored.ok ? stored.url : null;
}
