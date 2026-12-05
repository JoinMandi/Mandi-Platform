/** Data access — doctor_profiles + S3 photo storage. */
import type { Db } from "@/server/db/pool";
import { all, one, run } from "@/server/db/sql";
import { putPublicImage } from "@/server/storage";
import type { DoctorContactRow, DoctorRow } from "@/lib/types/database";

export type DoctorInput = Omit<DoctorRow, "id" | "created_at" | "updated_at">;

export async function listDoctors(db: Db): Promise<DoctorRow[]> {
  return all<DoctorRow>(db, `select * from web.doctor_profiles order by name asc`);
}

export async function insertDoctor(db: Db, input: DoctorInput): Promise<string | null> {
  const row = await one<{ id: string }>(
    db,
    `insert into web.doctor_profiles
       (name, practice, photo_url, bio, languages, booking_url, published,
        town, intro, fee_from, fee_to, booking_url_quick, uses_teams)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     returning id`,
    [
      input.name,
      input.practice,
      input.photo_url,
      input.bio,
      input.languages,
      input.booking_url,
      input.published,
      input.town,
      input.intro,
      input.fee_from,
      input.fee_to,
      input.booking_url_quick,
      input.uses_teams,
    ],
  );
  return row?.id ?? null;
}

export async function updateDoctor(
  db: Db,
  id: string,
  input: DoctorInput,
): Promise<void> {
  await run(
    db,
    `update web.doctor_profiles set
       name = $2, practice = $3, photo_url = $4, bio = $5,
       languages = $6, booking_url = $7, published = $8,
       town = $9, intro = $10, fee_from = $11, fee_to = $12,
       booking_url_quick = $13, uses_teams = $14
     where id = $1`,
    [
      id,
      input.name,
      input.practice,
      input.photo_url,
      input.bio,
      input.languages,
      input.booking_url,
      input.published,
      input.town,
      input.intro,
      input.fee_from,
      input.fee_to,
      input.booking_url_quick,
      input.uses_teams,
    ],
  );
}

export async function deleteDoctor(db: Db, id: string): Promise<void> {
  await run(db, `delete from web.doctor_profiles where id = $1`, [id]);
}

export async function listPublicDoctors(db: Db): Promise<DoctorRow[]> {
  return all<DoctorRow>(
    db,
    `select * from web.doctor_profiles where published order by name asc`,
  );
}

export async function getPublicDoctorById(
  db: Db,
  id: string,
): Promise<DoctorRow | null> {
  return one<DoctorRow>(
    db,
    `select * from web.doctor_profiles where id = $1 and published`,
    [id],
  );
}

/** Appointment email addresses (admin or service client): never public. */
export function listDoctorContacts(db: Db): Promise<DoctorContactRow[]> {
  return all<DoctorContactRow>(db, `select * from web.doctor_contacts`);
}

export function doctorContact(db: Db, doctorId: string): Promise<DoctorContactRow | null> {
  return one<DoctorContactRow>(db, `select * from web.doctor_contacts where doctor_id = $1`, [doctorId]);
}

export async function saveDoctorContact(db: Db, doctorId: string, appointmentEmail: string | null): Promise<void> {
  await run(
    db,
    `insert into web.doctor_contacts (doctor_id, appointment_email) values ($1,$2)
     on conflict (doctor_id) do update set appointment_email = excluded.appointment_email, updated_at = now()`,
    [doctorId, appointmentEmail],
  );
}

/** Any doctor by id, published or not (service client: her matched doctor). */
export function doctorById(db: Db, id: string): Promise<DoctorRow | null> {
  return one<DoctorRow>(db, `select * from web.doctor_profiles where id = $1`, [id]);
}

/** Uploads a photo to S3 and returns the app-relative URL. */
export async function uploadDoctorPhoto(file: File): Promise<string | null> {
  try {
    return await putPublicImage(file, "doctor-photos");
  } catch (error) {
    console.error("[doctors] photo upload failed", error);
    return null;
  }
}
