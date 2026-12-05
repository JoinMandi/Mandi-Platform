/**
 * Appointments with her doctor (Stage 7a: TP42, TP44b, TP47, TP53). Pure, no I/O.
 *
 * In 7a the team records appointments on /admin/matching (source "manual");
 * the doctor's outcome form books the six-week follow-up (source "outcome").
 * Bookings made in Calendly arrive in 7b. Times are SAST, written out in her
 * language.
 */
import { canMove, type JourneyStep } from "./journey";
import { addDays, longDate, sastDay, sastInstant, sastTime, type DayKey, type MemberLanguage } from "./member-dates";

export const APPOINTMENT_KINDS = ["first", "follow_up", "quick"] as const;
export type AppointmentKind = (typeof APPOINTMENT_KINDS)[number];

/** The team records first appointments and 15-minute ones; follow-ups come from the outcome form. */
export const RECORDABLE_KINDS: readonly AppointmentKind[] = ["first", "quick", "follow_up"];

export function isAppointmentKind(value: unknown): value is AppointmentKind {
  return typeof value === "string" && (APPOINTMENT_KINDS as readonly string[]).includes(value);
}

/** First appointments are 30 minutes; the follow-up is shorter; "see sooner" is 15. */
export const APPOINTMENT_MINUTES: Readonly<Record<AppointmentKind, number>> = {
  first: 30,
  follow_up: 15,
  quick: 15,
};

export type AppointmentStatus = "booked" | "attended" | "no_show" | "rescheduled" | "cancelled";

export interface Appointment {
  id: string;
  kind: AppointmentKind;
  /** ISO timestamp. */
  startsAt: string;
  status: AppointmentStatus;
}

export function endsAt(a: Pick<Appointment, "kind" | "startsAt">): Date {
  return new Date(Date.parse(a.startsAt) + APPOINTMENT_MINUTES[a.kind] * 60_000);
}

/** Her next booked appointment that hasn't ended yet, soonest first. */
export function nextAppointment<T extends Appointment>(list: readonly T[], now: Date): T | null {
  return (
    list
      .filter((a) => a.status === "booked" && endsAt(a).getTime() > now.getTime())
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0] ?? null
  );
}

/** Her first appointment (any status but cancelled or moved), or null. */
export function firstAppointment<T extends Appointment>(list: readonly T[]): T | null {
  return (
    list
      .filter((a) => a.kind === "first" && a.status !== "cancelled" && a.status !== "rescheduled")
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0] ?? null
  );
}

/** "Thursday 7 January", "18:00", "18:30": the card's date and times. */
export function appointmentWhen(a: Pick<Appointment, "kind" | "startsAt">, lang: MemberLanguage) {
  return { date: longDate(a.startsAt, lang), from: sastTime(a.startsAt), to: sastTime(endsAt(a)), day: sastDay(new Date(a.startsAt)) };
}

/** The admin form's date and time (SAST) as an ISO timestamp, or null when not valid. */
export function appointmentStart(day: unknown, time: unknown): string | null {
  const at = sastInstant(day, time);
  return at ? at.toISOString() : null;
}

/** The step a newly recorded appointment moves her journey to, if any: a first appointment books her. */
export function stepForNewAppointment(kind: AppointmentKind, current: JourneyStep | null): "booked" | null {
  return kind === "first" && canMove(current, "booked") ? "booked" : null;
}

/** "On [three days before] we'll ask you to make your blanket again." */
export function blanketAgainDay(followUpStartsAt: string): DayKey {
  return addDays(sastDay(new Date(followUpStartsAt)), -3);
}

// ── The 48-hour "Before your consultation" email ─────────────────

export const INTAKE_REMINDER_HOURS = 48;

/**
 * Due once her first appointment is 48 hours away or less (and not started),
 * when she hasn't sent her answers. The outbox key keeps it to one email.
 */
export function intakeReminderDue(
  a: Pick<Appointment, "kind" | "startsAt" | "status">,
  intakeSent: boolean,
  now: Date,
): boolean {
  if (a.kind !== "first" || a.status !== "booked" || intakeSent) return false;
  const until = Date.parse(a.startsAt) - now.getTime();
  return until > 0 && until <= INTAKE_REMINDER_HOURS * 3_600_000;
}

export function intakeReminderKey(appointmentId: string): string {
  return `intake-reminder:${appointmentId}`;
}

export function newAppointmentKey(appointmentId: string): string {
  return `new-appointment:${appointmentId}`;
}

// ── Booking links ────────────────────────────────────────────────

const LINK_MAX = 490;

/** An https link with a host and no user or password: any booking system will do. */
export function isHttpsLink(value: unknown): value is string {
  if (typeof value !== "string" || value.length > LINK_MAX || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * Calendly prefills the answer to the event's first custom question from
 * `a1`; other systems ignore it. The doctor's Calendly event asks "Mandi pilot
 * ID" first, so the team can tell who booked.
 */
export const PILOT_ID_PARAM = "a1";

/** Her doctor's booking link with her pilot ID added. Null when the link is not https. */
export function bookingLinkFor(link: string | null, pilot: string | null): string | null {
  if (!isHttpsLink(link)) return null;
  const url = new URL(link);
  if (pilot) url.searchParams.set(PILOT_ID_PARAM, pilot);
  return url.toString();
}

// ── See your doctor sooner (TP44b) ───────────────────────────────

export const SOONER_REASONS = ["bleeding", "side_effect", "new_symptom", "treatment", "other"] as const;
export type SoonerReason = (typeof SOONER_REASONS)[number];
export const SOONER_NOTE_MAX = 500;

export function isSoonerReason(value: unknown): value is SoonerReason {
  return typeof value === "string" && (SOONER_REASONS as readonly string[]).includes(value);
}

export function soonerNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().slice(0, SOONER_NOTE_MAX);
  return v.length > 0 ? v : null;
}
