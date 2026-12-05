/**
 * Data access — care.doctor_links (TP48). Only the SHA-256 of a token is
 * stored. The table is service role only; a doctor's request reads what it
 * needs through the security-definer functions in 0019, on the app role with
 * `withDoctorLink`.
 */
import type { Db } from "@/server/db/pool";
import { one } from "@/server/db/sql";
import type { DoctorLinkInfoRow, DoctorLinkRow } from "@/lib/types/database";

/** Her link for this doctor, if any (service client). */
export function findDoctorLink(db: Db, userId: string, doctorId: string): Promise<DoctorLinkRow | null> {
  return one<DoctorLinkRow>(db, `select * from care.doctor_links where user_id = $1 and doctor_id = $2`, [userId, doctorId]);
}

/** Creates her link for this doctor once; returns the row either way (service client). */
export async function ensureDoctorLinkRow(
  db: Db,
  input: { id: string; user_id: string; visitor_id: string; doctor_id: string; token_hash: string },
): Promise<DoctorLinkRow> {
  await db.query(
    `insert into care.doctor_links (id, user_id, visitor_id, doctor_id, token_hash)
     values ($1,$2,$3,$4,$5) on conflict (user_id, doctor_id) do nothing`,
    [input.id, input.user_id, input.visitor_id, input.doctor_id, input.token_hash],
  );
  const row = await findDoctorLink(db, input.user_id, input.doctor_id);
  if (!row) throw new Error("doctor link not saved");
  return row;
}

/** The live link this request carries, or null (withDoctorLink client). */
export function doctorLinkInfo(db: Db): Promise<DoctorLinkInfoRow | null> {
  return one<DoctorLinkInfoRow>(db, `select * from care.doctor_link_info()`);
}

/** Gate 2: marks the first open; true only the first time (withDoctorLink client). */
export async function markDoctorLinkOpened(db: Db): Promise<boolean> {
  const row = await one<{ first: boolean }>(db, `select care.doctor_link_opened() as first`);
  return Boolean(row?.first);
}

/** Is this woman's link for this doctor live right now? (service client) */
export async function doctorLinkLive(db: Db, link: Pick<DoctorLinkRow, "user_id" | "visitor_id" | "doctor_id">): Promise<boolean> {
  const row = await one<{ live: boolean }>(db, `select care.doctor_link_live($1,$2,$3) as live`, [
    link.user_id,
    link.visitor_id,
    link.doctor_id,
  ]);
  return Boolean(row?.live);
}
