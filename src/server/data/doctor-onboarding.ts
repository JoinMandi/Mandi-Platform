/**
 * Data access — doctor onboarding (Stage 7c, migration 0020):
 * web.doctor_onboarding (her answers and status) and
 * web.doctor_onboarding_links (only the token's SHA-256; service role only).
 *
 * The doctor's own requests run on the app role through `withOnboardingLink`;
 * RLS lets that link see and change her one profile and onboarding row while
 * the link is live. The team's requests run as admin (`withUser`), link
 * creation on the service role.
 */
import type { Db } from "@/server/db/pool";
import { all, one, run } from "@/server/db/sql";
import type { DoctorOnboardingLinkRow, DoctorOnboardingRow, DoctorRow } from "@/lib/types/database";

/** Columns her link may write on web.doctor_profiles (0020's trigger refuses `published` and `intro`). */
export type ProfilePatch = Partial<
  Pick<DoctorRow, "name" | "town" | "languages" | "bio" | "photo_url" | "booking_url" | "booking_url_quick" | "uses_teams">
>;
const PROFILE_COLUMNS: readonly (keyof ProfilePatch)[] = [
  "name",
  "town",
  "languages",
  "bio",
  "photo_url",
  "booking_url",
  "booking_url_quick",
  "uses_teams",
];

export type OnboardingPatch = Partial<Omit<DoctorOnboardingRow, "doctor_id" | "updated_at">>;
const ONBOARDING_COLUMNS: readonly (keyof OnboardingPatch)[] = [
  "status",
  "practice_name",
  "hpcsa_number",
  "booking_mode",
  "video_platform",
  "video_other",
  "hours",
  "fee_first",
  "fee_follow_up",
  "fee_quick",
  "claims_help",
  "extra_questions",
  "note",
  "agreed_recording_at",
  "agreed_cover_at",
  "agreed_training_at",
  "agreed_notes_at",
  "sections_done",
  "sent_at",
  "started_at",
  "submitted_at",
];

/** "set a = $2, b = $3" for the allowed keys present in `patch`; params start at $2. */
function setList<P extends object>(patch: P, allowed: readonly (keyof P)[]): { sql: string; params: unknown[] } {
  const keys = allowed.filter((k) => Object.prototype.hasOwnProperty.call(patch, k));
  return {
    sql: keys.map((k, i) => `${String(k)} = $${i + 2}`).join(", "),
    params: keys.map((k) => patch[k]),
  };
}

// ── Answers ──────────────────────────────────────────────────────

export function onboardingFor(db: Db, doctorId: string): Promise<DoctorOnboardingRow | null> {
  return one<DoctorOnboardingRow>(db, `select * from web.doctor_onboarding where doctor_id = $1`, [doctorId]);
}

/** Every doctor's onboarding row (admin or service client). */
export function listOnboarding(db: Db): Promise<DoctorOnboardingRow[]> {
  return all<DoctorOnboardingRow>(db, `select * from web.doctor_onboarding`);
}

/**
 * What her matched doctor's onboarding adds to her screens: the extra
 * questions and the medical aid answer (service client). No row yet: none of
 * either.
 */
export async function herDoctorOnboarding(
  db: Db,
  doctorId: string,
): Promise<Pick<DoctorOnboardingRow, "extra_questions" | "claims_help">> {
  const row = await one<Pick<DoctorOnboardingRow, "extra_questions" | "claims_help">>(
    db,
    `select extra_questions, claims_help from web.doctor_onboarding where doctor_id = $1`,
    [doctorId],
  );
  return row ?? { extra_questions: [], claims_help: null };
}

/** Creates the row once (admin or service client). */
export async function ensureOnboardingRow(db: Db, doctorId: string): Promise<void> {
  await run(db, `insert into web.doctor_onboarding (doctor_id) values ($1) on conflict (doctor_id) do nothing`, [doctorId]);
}

export async function updateOnboarding(db: Db, doctorId: string, patch: OnboardingPatch): Promise<number> {
  const set = setList(patch, ONBOARDING_COLUMNS);
  if (!set.sql) return 0;
  return run(db, `update web.doctor_onboarding set ${set.sql} where doctor_id = $1`, [doctorId, ...set.params]);
}

/** A new link was sent: Not sent becomes Sent; a doctor who has started keeps her status. */
export async function markOnboardingSent(db: Db, doctorId: string, at: Date): Promise<void> {
  await run(
    db,
    `update web.doctor_onboarding
        set sent_at = $2, status = case when status = 'not_sent' then 'sent' else status end
      where doctor_id = $1`,
    [doctorId, at.toISOString()],
  );
}

// ── Links (service client) ───────────────────────────────────────

/** Cancels every open link for this doctor; returns how many. */
export function cancelOnboardingLinks(db: Db, doctorId: string, at: Date): Promise<number> {
  return run(
    db,
    `update web.doctor_onboarding_links set cancelled_at = $2 where doctor_id = $1 and cancelled_at is null`,
    [doctorId, at.toISOString()],
  );
}

export async function insertOnboardingLink(
  db: Db,
  input: { doctor_id: string; token_hash: string; expires_at: Date; created_by: string | null; created_at: Date },
): Promise<DoctorOnboardingLinkRow> {
  const row = await one<DoctorOnboardingLinkRow>(
    db,
    `insert into web.doctor_onboarding_links (doctor_id, token_hash, created_at, expires_at, created_by)
     values ($1,$2,$3,$4,$5) returning *`,
    [input.doctor_id, input.token_hash, input.created_at.toISOString(), input.expires_at.toISOString(), input.created_by],
  );
  if (!row) throw new Error("onboarding link not saved");
  return row;
}

// ── The doctor's own link (withOnboardingLink client) ────────────

/** The doctor this request's link is for, or null when the link is not live. */
export async function onboardingLinkDoctor(db: Db): Promise<string | null> {
  const row = await one<{ id: string | null }>(db, `select web.onboarding_link_doctor() as id`);
  return row?.id ?? null;
}

export function linkDoctorProfile(db: Db, doctorId: string): Promise<DoctorRow | null> {
  return one<DoctorRow>(db, `select * from web.doctor_profiles where id = $1`, [doctorId]);
}

export async function updateLinkProfile(db: Db, doctorId: string, patch: ProfilePatch): Promise<number> {
  const set = setList(patch, PROFILE_COLUMNS);
  if (!set.sql) return 0;
  return run(db, `update web.doctor_profiles set ${set.sql} where id = $1`, [doctorId, ...set.params]);
}
