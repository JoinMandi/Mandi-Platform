"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/auth";
import { withUser } from "@/server/db/withUser";
import {
  listDoctors,
  insertDoctor,
  updateDoctor,
  deleteDoctor,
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

export async function saveDoctor(
  id: string | null,
  input: DoctorInput,
): Promise<void> {
  const actor = await requireAdmin();
  await withUser({ id: actor.id, role: actor.role }, async (db) => {
    if (id) await updateDoctor(db, id, input);
    else await insertDoctor(db, input);
  });
  revalidatePath("/admin/doctors");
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
