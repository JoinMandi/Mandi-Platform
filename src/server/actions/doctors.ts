"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/auth";
import { withUser } from "@/server/db/withUser";
import { doctorFormIssues, type DoctorFormIssue } from "@/lib/domain/doctor-profile";
import {
  listDoctors,
  listDoctorContacts,
  insertDoctor,
  updateDoctor,
  deleteDoctor,
  saveDoctorContact,
  uploadDoctorPhoto,
  type DoctorInput,
} from "@/server/data/doctors";
import { listDoctorApplications } from "@/server/data/exhibition-signups";
import type { DoctorRow } from "@/lib/types/database";
import type { DoctorApplicationListItem } from "@/lib/types/models";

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

/**
 * Saves a profile and its appointment email. Booking links must be https
 * (any system); the address is kept apart from the public profile.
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
  await withUser({ id: actor.id, role: actor.role }, async (db) => {
    const doctorId = id ? (await updateDoctor(db, id, input), id) : await insertDoctor(db, input);
    if (doctorId) await saveDoctorContact(db, doctorId, email);
  });
  revalidatePath("/admin/doctors");
  return { ok: true };
}

export async function removeDoctor(id: string): Promise<void> {
  const actor = await requireAdmin();
  await withUser({ id: actor.id, role: actor.role }, (db) => deleteDoctor(db, id));
  revalidatePath("/admin/doctors");
}

export async function uploadDoctorPhotoAction(file: File): Promise<string | null> {
  await requireAdmin();
  return uploadDoctorPhoto(file);
}
