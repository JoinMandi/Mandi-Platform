/**
 * Data access — care.intake_answers, "Before your consultation" (TP46). Her
 * own row through `withUser`, or hers through a live doctor link
 * (`withDoctorLink`): RLS decides. She can write until her first appointment
 * starts (RLS, care.intake_locked()).
 */
import type { Db } from "@/server/db/pool";
import { one, run } from "@/server/db/sql";
import type { IntakeAnswersRow } from "@/lib/types/database";

export function intakeFor(db: Db, userId: string): Promise<IntakeAnswersRow | null> {
  return one<IntakeAnswersRow>(db, `select * from care.intake_answers where user_id = $1`, [userId]);
}

export async function saveIntake(db: Db, userId: string, answers: unknown): Promise<boolean> {
  const n = await run(
    db,
    `insert into care.intake_answers (user_id, answers) values ($1, $2::jsonb)
     on conflict (user_id) do update set answers = excluded.answers, sent_at = now()`,
    [userId, JSON.stringify(answers)],
  );
  return n === 1;
}

/** Is "Before your consultation" closed for her (her first appointment has started)? */
export async function intakeLocked(db: Db, userId: string): Promise<boolean> {
  const row = await one<{ locked: boolean }>(db, `select care.intake_locked($1) as locked`, [userId]);
  return Boolean(row?.locked);
}
