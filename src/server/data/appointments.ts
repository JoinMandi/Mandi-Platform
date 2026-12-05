/**
 * Data access — care.appointments (Stage 7a). Members read their own rows,
 * admins read all, a live doctor link reads hers (RLS, 0019). Writes go
 * through the service client: recording one also moves her journey and
 * queues the doctor's email in the same transaction.
 */
import type { Db } from "@/server/db/pool";
import { all, one, run } from "@/server/db/sql";
import type { AppointmentKind, AppointmentRow, AppointmentSource, AppointmentStatus } from "@/lib/types/database";

export async function insertAppointment(
  db: Db,
  input: {
    user_id: string;
    visitor_id: string;
    doctor_id: string;
    kind: AppointmentKind;
    starts_at: string;
    source: AppointmentSource;
    created_by: string | null;
  },
): Promise<AppointmentRow> {
  const row = await one<AppointmentRow>(
    db,
    `insert into care.appointments (user_id, visitor_id, doctor_id, kind, starts_at, source, created_by)
     values ($1,$2,$3,$4,$5,$6,$7) returning *`,
    [input.user_id, input.visitor_id, input.doctor_id, input.kind, input.starts_at, input.source, input.created_by],
  );
  if (!row) throw new Error("appointment not inserted");
  return row;
}

/** Her appointments with one doctor (or all), oldest first. Any client RLS lets see them. */
export function appointmentsForUser(db: Db, userId: string, doctorId?: string): Promise<AppointmentRow[]> {
  return all<AppointmentRow>(
    db,
    `select * from care.appointments
      where user_id = $1 and ($2::uuid is null or doctor_id = $2)
      order by starts_at, created_at`,
    [userId, doctorId ?? null],
  );
}

export function findAppointment(db: Db, id: string): Promise<AppointmentRow | null> {
  return one<AppointmentRow>(db, `select * from care.appointments where id = $1`, [id]);
}

export async function setAppointmentStatus(db: Db, id: string, status: AppointmentStatus): Promise<void> {
  await run(db, `update care.appointments set status = $2 where id = $1`, [id, status]);
}

/** Lock her appointment rows while one is recorded or an outcome is saved (service client). */
export async function lockAppointment(db: Db, id: string): Promise<AppointmentRow | null> {
  return one<AppointmentRow>(db, `select * from care.appointments where id = $1 for update`, [id]);
}

export interface ReminderCandidate {
  appointment_id: string;
  user_id: string;
  doctor_id: string;
  starts_at: string;
  /** Her account email: for the outbox row only. Never shown or logged. */
  email: string | null;
  language_code: string | null;
}

/**
 * First appointments starting between now and `until` that are still booked,
 * where she hasn't sent "Before your consultation" (service client).
 */
export function firstAppointmentsWithoutIntake(db: Db, now: string, until: string): Promise<ReminderCandidate[]> {
  return all<ReminderCandidate>(
    db,
    `select a.id as appointment_id, a.user_id, a.doctor_id, a.starts_at, u.email, u.language_code
       from care.appointments a
       join web.users u on u.id = a.user_id
      where a.kind = 'first' and a.status = 'booked'
        and a.starts_at > $1 and a.starts_at <= $2
        and not exists (select 1 from care.intake_answers i where i.user_id = a.user_id)
      order by a.starts_at`,
    [now, until],
  );
}
