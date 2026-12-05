/**
 * Data access — care.appointment_outcomes and care.treatment_plan_rows
 * (TP51). Service role only. Treatment rows are for reminder timing only:
 * nothing here may be logged, emailed or posted.
 */
import type { Db } from "@/server/db/pool";
import { one } from "@/server/db/sql";
import type { Outcome } from "@/lib/domain/outcome";
import type { AppointmentOutcomeRow } from "@/lib/types/database";

export function outcomeFor(db: Db, appointmentId: string): Promise<AppointmentOutcomeRow | null> {
  return one<AppointmentOutcomeRow>(db, `select * from care.appointment_outcomes where appointment_id = $1`, [appointmentId]);
}

export async function insertOutcome(db: Db, appointmentId: string, o: Outcome, followUpId: string): Promise<void> {
  await db.query(
    `insert into care.appointment_outcomes
       (appointment_id, attended, read_summary, changed, referred_to, fee_rand, usefulness, follow_up_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [appointmentId, o.attended, o.readSummary, o.changed, o.referredTo, o.feeRand, o.usefulness, followUpId],
  );
}

export async function insertTreatmentRows(db: Db, appointmentId: string, userId: string, o: Outcome): Promise<void> {
  for (const t of o.treatments) {
    await db.query(
      `insert into care.treatment_plan_rows (appointment_id, user_id, treatment, frequency, starts_on)
       values ($1,$2,$3,$4,$5)`,
      [appointmentId, userId, t.treatment, t.frequency, t.startsOn],
    );
  }
}
