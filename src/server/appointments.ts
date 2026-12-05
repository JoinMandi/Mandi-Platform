/**
 * Appointments, the application side (Stage 7a). Server only; not a Server
 * Action. Callers check the admin first (src/server/actions/appointments.ts).
 *
 * - `recordAppointment`: the team records an appointment for a matched woman
 *   on /admin/matching. In one transaction: the appointment, her `booked`
 *   step (first appointments), her doctor link and the new appointment email
 *   to the doctor (TP47). Then the email is sent.
 * - `queueIntakeReminders`: the sweep's 48-hour "Before your consultation"
 *   email (TP46), once per appointment, only if she hasn't answered.
 *
 * Pilot IDs, times and yes/no only: no health data in an email, a log or Slack.
 */
import { pilotId, pilotNoFrom } from "@/lib/domain/alerts";
import {
  INTAKE_REMINDER_HOURS,
  appointmentStart,
  intakeReminderDue,
  intakeReminderKey,
  isAppointmentKind,
  newAppointmentKey,
  stepForNewAppointment,
  type AppointmentKind,
} from "@/lib/domain/appointments";
import { doctorShortName, hasActiveConsent } from "@/lib/domain/member";
import { memberLanguage, sastDay, sastTime } from "@/lib/domain/member-dates";
import type { JourneyStep } from "@/lib/domain/journey";
import { firstAppointmentsWithoutIntake, insertAppointment } from "@/server/data/appointments";
import { consentEventsForMember } from "@/server/data/consents";
import { doctorById, doctorContact } from "@/server/data/doctors";
import { intakeFor } from "@/server/data/intake";
import { lastJourneyEvent, lockVisitorJourney } from "@/server/data/journey-events";
import { matchedDoctorIdFor } from "@/server/data/matching";
import { findVisitorByPilotNo } from "@/server/data/visitors";
import type { Db } from "@/server/db/pool";
import { withService } from "@/server/db/withUser";
import { doctorSummaryUrl, ensureDoctorLink } from "@/server/doctor-links";
import { dispatchEmails, emailContext, queueEmail } from "@/server/email";
import { recordJourneyStep, type ServiceRunner } from "@/server/journey-events";

/** Her steps once matched, while her journey is still going. */
const MATCHED_STEPS: readonly JourneyStep[] = ["matched", "booked", "attended", "no_show", "checkin_6week", "checkin_4month"];

export type RecordError = "notFound" | "notMatched" | "kind" | "when" | "past" | "noAccount" | "failed";
export type RecordResult =
  | { ok: true; pilotId: string; doctorName: string; emailQueued: boolean }
  | { ok: false; error: RecordError };

export interface AppointmentDeps {
  service?: ServiceRunner;
  now?: Date;
  dispatch?: (opts: { key: string }) => Promise<unknown>;
}

/** The doctor's name as the email greets them: "Sarah Testdoctor" (no "Dr"). */
function greetingName(name: string): string {
  return name.trim().replace(/^dr\.?\s+/i, "");
}

async function consentGiven(db: Db, userId: string, visitorId: string, code: "C4"): Promise<boolean> {
  const rows = await consentEventsForMember(db, userId, visitorId);
  return hasActiveConsent(
    rows.map((r) => ({ code: r.consent_code, action: r.action, at: r.recorded_at, channels: r.channels })),
    code,
  );
}

export async function recordAppointment(
  input: { pilotId: string; kind: unknown; day: unknown; time: unknown; adminId: string },
  deps: AppointmentDeps = {},
): Promise<RecordResult> {
  const now = deps.now ?? new Date();
  const no = pilotNoFrom(input.pilotId);
  if (!no) return { ok: false, error: "notFound" };
  if (!isAppointmentKind(input.kind)) return { ok: false, error: "kind" };
  const kind: AppointmentKind = input.kind;
  const startsAt = appointmentStart(input.day, input.time);
  if (!startsAt) return { ok: false, error: "when" };
  if (Date.parse(startsAt) <= now.getTime()) return { ok: false, error: "past" };

  const service = deps.service ?? withService;
  let outcome: RecordResult & { key?: string };
  try {
    outcome = await service(async (db): Promise<RecordResult & { key?: string }> => {
      const visitor = await findVisitorByPilotNo(db, no);
      if (!visitor) return { ok: false, error: "notFound" };
      if (!visitor.user_id) return { ok: false, error: "noAccount" };
      await lockVisitorJourney(db, visitor.visitor_id);
      const last = await lastJourneyEvent(db, visitor.visitor_id);
      const step = (last?.step ?? null) as JourneyStep | null;
      if (!step || !MATCHED_STEPS.includes(step)) return { ok: false, error: "notMatched" };
      const doctorId = await matchedDoctorIdFor(db, visitor.visitor_id);
      const doctor = doctorId ? await doctorById(db, doctorId) : null;
      if (!doctor) return { ok: false, error: "notMatched" };

      const appt = await insertAppointment(db, {
        user_id: visitor.user_id,
        visitor_id: visitor.visitor_id,
        doctor_id: doctor.id,
        kind,
        starts_at: startsAt,
        source: "manual",
        created_by: input.adminId,
      });
      const move = stepForNewAppointment(kind, step);
      if (move) await recordJourneyStep(visitor, move, { appointment_id: appt.id, doctor_id: doctor.id }, (fn) => fn(db));

      const token = await ensureDoctorLink(db, { userId: visitor.user_id, visitorId: visitor.visitor_id, doctorId: doctor.id });
      const contact = await doctorContact(db, doctor.id);
      let key: string | undefined;
      if (contact?.appointment_email) {
        const [c4, intake] = await Promise.all([
          consentGiven(db, visitor.user_id, visitor.visitor_id, "C4"),
          intakeFor(db, visitor.user_id),
        ]);
        key = newAppointmentKey(appt.id);
        await queueEmail(db, {
          key,
          template: "new-appointment",
          lang: "en",
          to: contact.appointment_email,
          params: {
            doctorName: greetingName(doctor.name),
            pilotId: pilotId(no),
            appointmentDate: sastDay(new Date(startsAt)),
            appointmentTime: sastTime(startsAt),
            recording: c4 ? "yes" : "no",
            intakeReceived: intake ? "yes" : "no",
            summaryUrl: doctorSummaryUrl(emailContext().origin, token),
          },
        });
      }
      return { ok: true, pilotId: pilotId(no), doctorName: doctorShortName(doctor.name), emailQueued: Boolean(key), key };
    });
  } catch (error) {
    console.error(`[appointments] record failed: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
  if (outcome.ok && outcome.key) {
    const dispatch = deps.dispatch ?? ((opts: { key: string }) => dispatchEmails(opts));
    await dispatch({ key: outcome.key }).catch(() => console.error("[appointments] TP47 dispatch deferred"));
  }
  if (!outcome.ok) return outcome;
  return { ok: true, pilotId: outcome.pilotId, doctorName: outcome.doctorName, emailQueued: outcome.emailQueued };
}

/**
 * The sweep: one "Before your consultation" email per first appointment
 * 48 hours away or less, only when she hasn't answered (the outbox key keeps
 * it to one). Returns how many were queued; the sweep then sends them.
 */
export async function queueIntakeReminders(deps: { service?: ServiceRunner; now?: Date } = {}): Promise<{ intakeReminders: number }> {
  const service = deps.service ?? withService;
  const now = deps.now ?? new Date();
  const until = new Date(now.getTime() + INTAKE_REMINDER_HOURS * 3_600_000);
  return service(async (db) => {
    let intakeReminders = 0;
    for (const c of await firstAppointmentsWithoutIntake(db, now.toISOString(), until.toISOString())) {
      if (!c.email) continue;
      if (!intakeReminderDue({ kind: "first", status: "booked", startsAt: c.starts_at }, false, now)) continue;
      const doctor = await doctorById(db, c.doctor_id);
      if (!doctor) continue;
      const queued = await queueEmail(db, {
        key: intakeReminderKey(c.appointment_id),
        template: "intake-reminder",
        lang: memberLanguage(c.language_code),
        to: c.email,
        params: {
          doctorName: doctorShortName(doctor.name).replace(/^Dr\s+/, ""),
          appointmentDate: sastDay(new Date(c.starts_at)),
          appointmentTime: sastTime(c.starts_at),
          beforeUrl: `${emailContext().origin}/my-journey/doctor/before`,
        },
      });
      if (queued) intakeReminders++;
    }
    return { intakeReminders };
  });
}
