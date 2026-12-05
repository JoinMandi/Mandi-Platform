/**
 * The doctor's side (Stage 7a: TP48 her summary, TP51 the outcome form).
 * Server only; not a Server Action. Doctors are not users: everything here
 * starts from the private link's token, and reads run on the app role through
 * `withDoctorLink`, so RLS decides what the link may see (migration 0019).
 *
 * Her summary shows only what the spec lists, and only while the link is
 * live (she is matched to that doctor, her latest C3 is a grant, she has not
 * cancelled). Nothing here is logged but short error codes.
 */
import { pilotId } from "@/lib/domain/alerts";
import { buildSummary, DIARY_DAYS, type DoctorSummaryModel } from "@/lib/domain/doctor-summary";
import { EXTRA_QUESTION_IDS, extraQuestionsOn } from "@/lib/domain/extra-questions";
import { sanitiseIntake, type IntakeAnswers } from "@/lib/domain/intake";
import { canMove, type JourneyStep } from "@/lib/domain/journey";
import { addDays, sastDay } from "@/lib/domain/member-dates";
import { sanitiseAnswers } from "@/lib/domain/results";
import { clientIpFrom } from "@/lib/domain/signin";
import {
  appointmentStatusFor,
  journeyStepFor,
  sanitiseOutcome,
  type OutcomeError,
} from "@/lib/domain/outcome";
import type { AppointmentRow, SoonerRequestRow } from "@/lib/types/database";
import { appointmentsForUser, insertAppointment, lockAppointment, setAppointmentStatus } from "@/server/data/appointments";
import { diaryEntriesSince } from "@/server/data/diary";
import { doctorLinkInfo, doctorLinkLive, findDoctorLink, markDoctorLinkOpened } from "@/server/data/doctor-links";
import { intakeFor } from "@/server/data/intake";
import { lastJourneyEvent, lockVisitorJourney } from "@/server/data/journey-events";
import { insertOutcome, insertTreatmentRows, outcomeFor } from "@/server/data/outcomes";
import { submittedRunsForUser } from "@/server/data/questionnaire-runs";
import { soonerRequestsFor } from "@/server/data/sooner-requests";
import { findVisitor } from "@/server/data/visitors";
import { withDoctorLink, withService } from "@/server/db/withUser";
import { doctorLinkLimiter, doctorTokenHash, isDoctorToken } from "@/server/doctor-links";
import { recordJourneyStep, type ServiceRunner } from "@/server/journey-events";

export interface DoctorSummaryScreen extends DoctorSummaryModel {
  pilot: string;
  firstConsultation: string | null;
  /** The language she answered her questionnaire in (her C3 language). */
  language: string | null;
  sharedAt: string | null;
  recordingAt: string | null;
  intake: { sentAt: string; answers: IntakeAnswers } | null;
  sooner: Pick<SoonerRequestRow, "reason" | "note" | "created_at">[];
  /** The appointment waiting for an outcome, if any. */
  awaitingOutcome: { id: string; startsAt: string } | null;
}

/** "q29" or "29" → "29", as her runs store them. */
function byQuestionId(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) out[k.replace(/^q/, "")] = v;
  return out;
}

/** Her appointments with this doctor: the latest still booked whose start has passed or is today waits for an outcome. */
function awaiting(list: AppointmentRow[], now: Date): AppointmentRow | null {
  const today = sastDay(now);
  return (
    list
      .filter((a) => a.status === "booked" && sastDay(new Date(a.starts_at)) <= today)
      .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at))[0] ?? null
  );
}

/**
 * Her summary for the doctor holding this token, or null when the token is
 * not a live link. Marks the first open (Gate 2).
 */
export async function openDoctorSummary(token: unknown, now: Date = new Date()): Promise<DoctorSummaryScreen | null> {
  if (!isDoctorToken(token)) return null;
  return withDoctorLink(doctorTokenHash(token), async (db) => {
    const info = await doctorLinkInfo(db);
    if (!info || !info.pilot_no) return null;
    await markDoctorLinkOpened(db);
    const today = sastDay(now);
    const [runs, diary, intake, sooner, appointments] = await Promise.all([
      submittedRunsForUser(db, info.user_id),
      diaryEntriesSince(db, info.user_id, addDays(today, -(DIARY_DAYS - 1))),
      intakeFor(db, info.user_id),
      soonerRequestsFor(db, info.user_id),
      appointmentsForUser(db, info.user_id, info.doctor_id),
    ]);
    const memberRuns = runs.flatMap((r) => {
      const answers = sanitiseAnswers(byQuestionId(r.answers));
      return answers ? [{ id: r.id, answers, at: r.submitted_at }] : [];
    });
    const first = appointments.filter((a) => a.kind === "first" && a.status !== "cancelled" && a.status !== "rescheduled")[0];
    const waiting = awaiting(appointments, now);
    return {
      ...buildSummary(memberRuns, diary, today),
      pilot: pilotId(info.pilot_no),
      firstConsultation: first?.starts_at ?? null,
      language: info.c3_language,
      sharedAt: info.c3_at,
      recordingAt: info.c4_at,
      // Her answers to her doctor's extra questions (7c) show only while the flag is on.
      intake: intake
        ? { sentAt: intake.sent_at, answers: sanitiseIntake(intake.answers, extraQuestionsOn(process.env.DOCTOR_EXTRA_QUESTIONS_ENABLED) ? EXTRA_QUESTION_IDS : []) }
        : null,
      sooner: sooner.map((s) => ({ reason: s.reason, note: s.note, created_at: s.created_at })),
      awaitingOutcome: waiting ? { id: waiting.id, startsAt: waiting.starts_at } : null,
    };
  });
}

export type OutcomeResult =
  | { ok: true; followUpAt: string }
  | { ok: false; error: OutcomeError | "gone" | "noAppointment" | "failed" };

/**
 * TP51: saves the outcome for the appointment waiting for one, books her
 * six-week follow-up and moves her journey, in one transaction. The link is
 * checked again inside it, so a link that stopped working a moment ago saves
 * nothing.
 */
export async function sendOutcome(
  token: unknown,
  raw: Record<string, unknown>,
  deps: { now?: Date; service?: ServiceRunner } = {},
): Promise<OutcomeResult> {
  const now = deps.now ?? new Date();
  if (!isDoctorToken(token)) return { ok: false, error: "gone" };
  const checked = sanitiseOutcome(raw, now);
  if (!checked.ok) return checked;
  const outcome = checked.value;

  const info = await withDoctorLink(doctorTokenHash(token), (db) => doctorLinkInfo(db));
  if (!info) return { ok: false, error: "gone" };

  const service = deps.service ?? withService;
  try {
    return await service(async (db): Promise<OutcomeResult> => {
      const link = await findDoctorLink(db, info.user_id, info.doctor_id);
      if (!link || link.id !== info.link_id || !(await doctorLinkLive(db, link))) return { ok: false, error: "gone" };
      const visitor = await findVisitor(db, link.visitor_id);
      if (!visitor) return { ok: false, error: "gone" };
      await lockVisitorJourney(db, visitor.visitor_id);

      const target = awaiting(await appointmentsForUser(db, link.user_id, link.doctor_id), now);
      const appt = target ? await lockAppointment(db, target.id) : null;
      if (!appt || appt.status !== "booked" || (await outcomeFor(db, appt.id))) return { ok: false, error: "noAppointment" };

      const followUp = await insertAppointment(db, {
        user_id: link.user_id,
        visitor_id: link.visitor_id,
        doctor_id: link.doctor_id,
        kind: "follow_up",
        starts_at: outcome.followUpAt,
        source: "outcome",
        created_by: null,
      });
      await insertOutcome(db, appt.id, outcome, followUp.id);
      await insertTreatmentRows(db, appt.id, link.user_id, outcome);
      await setAppointmentStatus(db, appt.id, appointmentStatusFor(outcome.attended));

      // First appointments move her journey; a later one leaves it where it is.
      const last = (await lastJourneyEvent(db, visitor.visitor_id))?.step ?? null;
      const step = journeyStepFor(outcome.attended);
      if (appt.kind === "first" && canMove(last as JourneyStep | null, step)) {
        await recordJourneyStep(visitor, step, { appointment_id: appt.id }, (fn) => fn(db));
      }
      return { ok: true, followUpAt: followUp.starts_at };
    });
  } catch (error) {
    console.error(`[doctor-side] outcome failed: ${error instanceof Error ? error.name : "error"}`);
    return { ok: false, error: "failed" };
  }
}

/** What the outcome form needs: her pilot ID and the appointment it is for, or null when the link is not live. */
export async function outcomeForm(
  token: unknown,
  now: Date = new Date(),
): Promise<{ pilot: string; appointment: { id: string; startsAt: string } | null } | null> {
  if (!isDoctorToken(token)) return null;
  return withDoctorLink(doctorTokenHash(token), async (db) => {
    const info = await doctorLinkInfo(db);
    if (!info || !info.pilot_no) return null;
    const waiting = awaiting(await appointmentsForUser(db, info.user_id, info.doctor_id), now);
    return { pilot: pilotId(info.pilot_no), appointment: waiting ? { id: waiting.id, startsAt: waiting.starts_at } : null };
  });
}

/**
 * Page loads on /d/[token] are rate limited per IP address too (the token is
 * the only key, so guessing must stay slow). False means "too many".
 */
export function doctorPageAllowed(forwardedFor: string | null): boolean {
  return doctorLinkLimiter.allow(clientIpFrom(forwardedFor));
}
