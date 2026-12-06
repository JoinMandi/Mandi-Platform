/**
 * Her doctor (Stage 7a: TP38, TP39, TP42, TP44b, TP45, TP46, TP53), the
 * application side. Server only; not a Server Action. Pages call these;
 * mutations go through src/server/actions/her-doctor.ts.
 *
 * Booking is a link we open (Calendly or the doctor's own system), with her
 * pilot ID added. Appointments in 7a are recorded by the team.
 */
import { pilotId } from "@/lib/domain/alerts";
import {
  bookingLinkFor,
  firstAppointment,
  isSoonerReason,
  nextAppointment,
  soonerNote,
  type Appointment,
} from "@/lib/domain/appointments";
import { extraQuestionsFor, extraQuestionsOn, type ExtraQuestion } from "@/lib/domain/extra-questions";
import { showsClaimsLine } from "@/lib/domain/doctor-onboarding";
import { intakeEditable, sanitiseIntake, type IntakeAnswers } from "@/lib/domain/intake";
import { doctorShortName, hasActiveConsent } from "@/lib/domain/member";
import { sastDay } from "@/lib/domain/member-dates";
import type { AppointmentRow, DoctorRow } from "@/lib/types/database";
import { writeConsent } from "@/server/consents";
import { appointmentsForUser } from "@/server/data/appointments";
import { herDoctorOnboarding } from "@/server/data/doctor-onboarding";
import { doctorById } from "@/server/data/doctors";
import { intakeFor, saveIntake } from "@/server/data/intake";
import { matchedDoctorIdFor } from "@/server/data/matching";
import { insertSoonerRequest } from "@/server/data/sooner-requests";
import { withService, withUser } from "@/server/db/withUser";
import { consentEvents, type Member } from "@/server/member";
import { alertForDoctorStep } from "@/server/pilot-alerts";

const AFTER_MATCH = new Set(["matched", "booked", "attended", "no_show", "checkin_6week", "checkin_4month"]);

export interface HerDoctor {
  id: string;
  /** "Dr Naledi Dlamini" as stored. */
  fullName: string;
  /** "Dr Naledi". */
  short: string;
  initials: string;
  town: string | null;
  languages: string[];
  bio: string | null;
  photoUrl: string | null;
  usesTeams: boolean;
  hasFirstLink: boolean;
  hasQuickLink: boolean;
  /** She answered Yes to helping with medical aid claims in onboarding (7c). */
  claimsHelp: boolean;
}

function initialsOf(name: string): string {
  const parts = name.replace(/^dr\.?\s+/i, "").trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
}

function view(d: DoctorRow, claimsHelp: boolean | null = null): HerDoctor {
  return {
    id: d.id,
    fullName: /^dr\b/i.test(d.name.trim()) ? d.name.trim() : `Dr ${d.name.trim()}`,
    short: doctorShortName(d.name),
    initials: initialsOf(d.name),
    town: d.town,
    languages: d.languages ?? [],
    bio: d.bio,
    photoUrl: d.photo_url,
    usesTeams: d.uses_teams,
    hasFirstLink: Boolean(bookingLinkFor(d.booking_url, null)),
    hasQuickLink: Boolean(bookingLinkFor(d.booking_url_quick, null)),
    claimsHelp: showsClaimsLine(claimsHelp),
  };
}

const asUser = (m: Member) => ({ id: m.user.id, role: m.user.role });

/** The doctor she is matched with now (her raw row, server only), or null. */
async function matchedDoctor(m: Member): Promise<DoctorRow | null> {
  if (!m.visitor || !m.step || !AFTER_MATCH.has(m.step)) return null;
  const visitorId = m.visitor.visitor_id;
  return withService(async (db) => {
    const id = await matchedDoctorIdFor(db, visitorId);
    return id ? doctorById(db, id) : null;
  });
}

export function toAppointment(r: AppointmentRow): Appointment & { source: AppointmentRow["source"] } {
  return { id: r.id, kind: r.kind, startsAt: r.starts_at, status: r.status, source: r.source };
}

export interface DoctorScreen {
  doctor: HerDoctor;
  appointments: ReturnType<typeof toAppointment>[];
  next: ReturnType<typeof toAppointment> | null;
  /** Her six-week follow-up, booked by the doctor's outcome form, if it hasn't ended. */
  followUp: ReturnType<typeof toAppointment> | null;
  intake: { sentAt: string; answers: IntakeAnswers } | null;
  intakeOpen: boolean;
  recordingGiven: boolean;
  pilot: string | null;
  /** Her doctor's extra history questions (7c), empty unless DOCTOR_EXTRA_QUESTIONS_ENABLED is "true". */
  extraQuestions: ExtraQuestion[];
}

/**
 * From her doctor's onboarding row (service client): the extra questions she
 * chose, while DOCTOR_EXTRA_QUESTIONS_ENABLED is on, and her medical aid answer.
 */
async function onboardingFor(doctorId: string): Promise<{ extras: ExtraQuestion[]; claimsHelp: boolean | null }> {
  const row = await withService((db) => herDoctorOnboarding(db, doctorId));
  return {
    extras: extraQuestionsOn(process.env.DOCTOR_EXTRA_QUESTIONS_ENABLED) ? extraQuestionsFor(row.extra_questions) : [],
    claimsHelp: row.claims_help,
  };
}

/** Everything the doctor screens show; null when she isn't matched yet. */
export async function doctorScreen(m: Member, now: Date): Promise<DoctorScreen | null> {
  const row = await matchedDoctor(m);
  if (!row) return null;
  const [mine, events, onboarding] = await Promise.all([
    withUser(asUser(m), async (db) => ({
      appointments: await appointmentsForUser(db, m.user.id, row.id),
      intake: await intakeFor(db, m.user.id),
    })),
    consentEvents(m),
    onboardingFor(row.id),
  ]);
  const extraQuestions = onboarding.extras;
  const extraIds = extraQuestions.map((q) => q.id);
  const appointments = mine.appointments.map(toAppointment);
  const next = nextAppointment(appointments, now);
  const followUp = nextAppointment(
    appointments.filter((a) => a.kind === "follow_up" && a.source === "outcome"),
    now,
  );
  const first = firstAppointment(appointments);
  return {
    doctor: view(row, onboarding.claimsHelp),
    appointments,
    next,
    followUp,
    intake: mine.intake ? { sentAt: mine.intake.sent_at, answers: sanitiseIntake(mine.intake.answers, extraIds) } : null,
    intakeOpen: intakeEditable(first?.startsAt ?? null, now),
    recordingGiven: hasActiveConsent(events, "C4"),
    pilot: m.visitor?.pilot_no ? pilotId(m.visitor.pilot_no) : null,
    extraQuestions,
  };
}

/** Her doctor's booking link for this kind, with her pilot ID (server only: never sent before she asks). */
export async function bookingUrlFor(m: Member, kind: "first" | "quick"): Promise<string | null> {
  const row = await matchedDoctor(m);
  if (!row) return null;
  const pilot = m.visitor?.pilot_no ? pilotId(m.visitor.pilot_no) : null;
  return bookingLinkFor(kind === "first" ? row.booking_url : row.booking_url_quick, pilot);
}

/** Her doctor has no link: tell the team by pilot ID (once per woman per doctor and kind). */
export async function askTeamForTime(m: Member, kind: "first" | "quick"): Promise<void> {
  const row = await matchedDoctor(m);
  if (!row || !m.visitor) return;
  await alertForDoctorStep(m.visitor.visitor_id, "needsTime", `${row.id}:${kind}`);
}

/** TP39: she ticks the voice recording box. Saves C4 with the time and the wording version. */
export async function giveRecordingConsent(m: Member): Promise<void> {
  await withUser(asUser(m), (db) =>
    writeConsent(db, { code: "C4", language: m.lang, userId: m.user.id, visitorId: m.visitor?.visitor_id ?? null }),
  );
}

export type IntakeSave = { ok: true } | { ok: false; error: "closed" | "notMatched" | "failed" };

/** TP46: saves her answers; refused once her first appointment has started (RLS checks this too). */
export async function saveHerIntake(m: Member, raw: unknown, now: Date): Promise<IntakeSave> {
  const screen = await doctorScreen(m, now);
  if (!screen) return { ok: false, error: "notMatched" };
  if (!screen.intakeOpen) return { ok: false, error: "closed" };
  try {
    const extras = screen.extraQuestions.map((q) => q.id);
    await withUser(asUser(m), (db) => saveIntake(db, m.user.id, sanitiseIntake(raw, extras)));
    return { ok: true };
  } catch {
    console.error("[her-doctor] intake save failed");
    return { ok: false, error: "failed" };
  }
}

export type SoonerResult = { ok: true; url: string | null } | { ok: false; error: "reason" | "notMatched" | "failed" };

/** TP44b: stores why she wants to see her doctor sooner (it goes onto her summary), then her doctor's 15-minute link. */
export async function askSooner(m: Member, reason: unknown, note: unknown): Promise<SoonerResult> {
  if (!isSoonerReason(reason)) return { ok: false, error: "reason" };
  const row = await matchedDoctor(m);
  if (!row) return { ok: false, error: "notMatched" };
  try {
    await withUser(asUser(m), (db) => insertSoonerRequest(db, m.user.id, reason, soonerNote(note)));
  } catch {
    console.error("[her-doctor] sooner save failed");
    return { ok: false, error: "failed" };
  }
  const pilot = m.visitor?.pilot_no ? pilotId(m.visitor.pilot_no) : null;
  const url = bookingLinkFor(row.booking_url_quick, pilot);
  if (!url) await askTeamForTime(m, "quick");
  return { ok: true, url };
}

/** "Dr [Name] away? See another Mandi doctor": the team is told by pilot ID, at most once a day. */
export async function askForAnotherDoctor(m: Member, now: Date): Promise<boolean> {
  if (!m.visitor || !(await matchedDoctor(m))) return false;
  await alertForDoctorStep(m.visitor.visitor_id, "anotherDoctor", sastDay(now));
  return true;
}
